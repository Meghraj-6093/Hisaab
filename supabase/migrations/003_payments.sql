-- 003_payments.sql: payments (UPI and cash), confirm flow, balances with payments.

create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references public.rooms(id) on delete cascade,
  from_user         text not null references public.profiles(id),
  to_user           text not null references public.profiles(id),
  amount_paise      bigint not null,
  to_upi_id         text,          -- copied at the moment of paying, so later UPI changes don't rewrite history
  to_upi_name       text,
  method            text not null check (method in ('upi', 'cash')),
  status            text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
  note              text check (note is null or char_length(note) <= 200),
  client_request_id uuid unique,
  created_by        text not null references public.profiles(id),
  created_at        timestamptz not null default now(),
  decided_at        timestamptz,
  check (from_user <> to_user),
  check ((method = 'upi'  and amount_paise between 100 and 10000000)
      or (method = 'cash' and amount_paise between 100 and 100000000))
);
create index payments_room_idx on public.payments (room_id, created_at desc);
create index payments_to_pending_idx on public.payments (to_user) where status = 'pending';

alter table public.payments enable row level security;
revoke insert, update, delete on public.payments from anon, authenticated;
create policy payments_select on public.payments for select to authenticated
  using (public.is_room_member(room_id));

alter table public.messages
  add constraint messages_payment_fk foreign key (payment_id) references public.payments(id) on delete set null;

-- Payer records a payment they made (UPI app or cash). Starts as pending until the receiver confirms.
create or replace function public.record_payment(
  p_room_id uuid, p_to_user text, p_amount_paise bigint, p_method text,
  p_note text default null, p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  pid uuid; prof public.profiles;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_client_request_id is not null then
    select id into pid from public.payments where client_request_id = p_client_request_id and created_by = me;
    if pid is not null then return pid; end if;
  end if;
  if not public.is_member_of(p_room_id, me) or not public.is_member_of(p_room_id, p_to_user) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  select * into prof from public.profiles where id = p_to_user;
  insert into public.payments (room_id, from_user, to_user, amount_paise, to_upi_id, to_upi_name, method,
                               note, client_request_id, created_by)
  values (p_room_id, me, p_to_user, p_amount_paise,
          case when p_method = 'upi' then prof.upi_id end,
          case when p_method = 'upi' then prof.upi_name end,
          p_method, nullif(btrim(p_note), ''), p_client_request_id, me)
  returning id into pid;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p_room_id, me, 'payment', public.display_name_of(me) || ' paid ' || public.display_name_of(p_to_user), pid);
  return pid;
end $$;

-- Receiver confirms (true) or says they did not get it (false). Calling twice is harmless.
create or replace function public.confirm_payment(p_payment_id uuid, p_accepted boolean)
returns text language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  p public.payments; new_status text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if p.to_user <> me then raise exception 'not_receiver' using errcode = '42501'; end if;
  new_status := case when p_accepted then 'confirmed' else 'rejected' end;
  if p.status = new_status then return p.status; end if;
  if p.status <> 'pending' then raise exception 'payment_already_decided' using errcode = 'P0001'; end if;
  update public.payments set status = new_status, decided_at = now() where id = p.id;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p.room_id, me, 'system',
          public.display_name_of(me) ||
          case when p_accepted then ' confirmed the payment from ' else ' did not receive the payment from ' end ||
          public.display_name_of(p.from_user), p.id);
  return new_status;
end $$;

-- Payer takes back a pending payment (for example, the UPI app failed).
create or replace function public.cancel_payment(p_payment_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  p public.payments;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if p.from_user <> me then raise exception 'not_payer' using errcode = '42501'; end if;
  if p.status = 'cancelled' then return; end if;
  if p.status <> 'pending' then raise exception 'payment_already_decided' using errcode = 'P0001'; end if;
  update public.payments set status = 'cancelled', decided_at = now() where id = p.id;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p.room_id, me, 'system', public.display_name_of(me) || ' cancelled a payment', p.id);
end $$;

-- Receiver records cash they got. Confirmed at once because the receiver is the one saying so.
create or replace function public.record_cash_received(
  p_room_id uuid, p_from_user text, p_amount_paise bigint, p_note text default null, p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  pid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_client_request_id is not null then
    select id into pid from public.payments where client_request_id = p_client_request_id and created_by = me;
    if pid is not null then return pid; end if;
  end if;
  if not public.is_member_of(p_room_id, me) or not public.is_member_of(p_room_id, p_from_user) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  insert into public.payments (room_id, from_user, to_user, amount_paise, method, status, note,
                               client_request_id, created_by, decided_at)
  values (p_room_id, p_from_user, me, p_amount_paise, 'cash', 'confirmed', nullif(btrim(p_note), ''),
          p_client_request_id, me, now())
  returning id into pid;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p_room_id, me, 'payment', public.display_name_of(me) || ' got cash from ' || public.display_name_of(p_from_user), pid);
  return pid;
end $$;

-- Balances now count confirmed payments. Same columns as in 002.
create or replace view public.room_balances with (security_invoker = true) as
with ledger as (
  select e.room_id, e.paid_by as user_id, e.amount_paise as paid, 0::bigint as used, 0::bigint as sent, 0::bigint as received
  from public.expenses e where e.deleted_at is null
  union all
  select e.room_id, s.user_id, 0, s.share_paise, 0, 0
  from public.expense_shares s join public.expenses e on e.id = s.expense_id where e.deleted_at is null
  union all
  select p.room_id, p.from_user, 0, 0, p.amount_paise, 0 from public.payments p where p.status = 'confirmed'
  union all
  select p.room_id, p.to_user, 0, 0, 0, p.amount_paise from public.payments p where p.status = 'confirmed'
  union all
  select m.room_id, m.user_id, 0, 0, 0, 0 from public.room_members m
)
select room_id, user_id,
       sum(paid)::bigint as paid_paise, sum(used)::bigint as share_paise,
       sum(sent)::bigint as sent_paise, sum(received)::bigint as received_paise,
       (sum(paid) - sum(used) + sum(sent) - sum(received))::bigint as net_paise
from ledger group by room_id, user_id;

alter publication supabase_realtime add table public.payments;
