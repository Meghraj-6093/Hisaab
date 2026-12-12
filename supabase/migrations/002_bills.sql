-- 002_bills.sql: bills, shares, bill items (the item-split screen is a Pro feature), balances, room people.

alter table public.rooms add column archived_at timestamptz;

create table public.expenses (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references public.rooms(id) on delete cascade,
  paid_by           text not null references public.profiles(id),
  title             text not null check (char_length(btrim(title)) between 1 and 80),
  amount_paise      bigint not null check (amount_paise between 1 and 100000000),
  split_type        text not null check (split_type in ('equal', 'exact', 'percent', 'items')),
  category          text not null default 'other'
                    check (category in ('food', 'travel', 'stay', 'rent', 'utilities', 'groceries', 'shopping', 'fun', 'other')),
  spent_on          date not null default ((now() at time zone 'Asia/Kolkata')::date),
  note              text check (note is null or char_length(note) <= 500),
  items_extra_paise bigint not null default 0,        -- tax/service (+) or discount (-) for split_type = 'items'
  receipt_path      text,                              -- storage path in bucket 'receipts' (phase 5)
  recurring_bill_id uuid,                              -- FK added in 005
  client_request_id uuid unique,                       -- set by the app to make retries safe
  created_by        text not null references public.profiles(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index expenses_room_idx on public.expenses (room_id, created_at desc) where deleted_at is null;

create table public.expense_shares (
  expense_id  uuid not null references public.expenses(id) on delete cascade,
  user_id     text not null references public.profiles(id),
  share_paise bigint not null check (share_paise >= 0),
  percent_bp  int check (percent_bp between 0 and 10000),  -- only for split_type = 'percent'
  primary key (expense_id, user_id)
);
create index expense_shares_user_idx on public.expense_shares (user_id);

create table public.expense_items (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.expenses(id) on delete cascade,
  position     int not null,
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  amount_paise bigint not null check (amount_paise between 1 and 100000000),
  unique (expense_id, position)
);

create table public.expense_item_people (
  item_id uuid not null references public.expense_items(id) on delete cascade,
  user_id text not null references public.profiles(id),
  primary key (item_id, user_id)
);

alter table public.messages
  add constraint messages_expense_fk foreign key (expense_id) references public.expenses(id) on delete set null;

alter table public.expenses            enable row level security;
alter table public.expense_shares      enable row level security;
alter table public.expense_items       enable row level security;
alter table public.expense_item_people enable row level security;

-- Read-only for members. All writes go through the RPCs below.
revoke insert, update, delete on public.expenses, public.expense_shares, public.expense_items, public.expense_item_people from anon, authenticated;
create policy expenses_select on public.expenses for select to authenticated
  using (public.is_room_member(room_id));
create policy expense_shares_select on public.expense_shares for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_room_member(e.room_id)));
create policy expense_items_select on public.expense_items for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_room_member(e.room_id)));
create policy expense_item_people_select on public.expense_item_people for select to authenticated
  using (exists (select 1 from public.expense_items i join public.expenses e on e.id = i.expense_id
                 where i.id = item_id and public.is_room_member(e.room_id)));

-- Feature gate. A no-op until 005 replaces it with the Pro check.
create or replace function public.assert_feature(p_user text, p_feature text)
returns void language plpgsql stable
set search_path = ''
as $$ begin return; end $$;

create or replace function public.is_member_of(p_room uuid, p_user text)
returns boolean language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.room_members where room_id = p_room and user_id = p_user) $$;

create or replace function public.display_name_of(p_user text)
returns text language sql stable security definer
set search_path = ''
as $$ select coalesce((select display_name from public.profiles where id = p_user), 'Someone') $$;

-- Validates input and writes shares and items for an expense. Raises on any problem.
create or replace function public._write_expense_parts(
  p_expense_id uuid, p_room_id uuid, p_amount_paise bigint, p_split_type text,
  p_shares jsonb, p_items jsonb, p_items_extra_paise bigint)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s jsonb; it jsonb; uid text; pos int := 0; item_id uuid;
  total bigint := 0; any_positive boolean := false; bp_total int := 0; items_total bigint := 0;
begin
  if p_shares is null or jsonb_typeof(p_shares) <> 'array' or jsonb_array_length(p_shares) = 0 then
    raise exception 'shares_required' using errcode = 'P0001';
  end if;
  if (select count(distinct x->>'user_id') from jsonb_array_elements(p_shares) x) <> jsonb_array_length(p_shares) then
    raise exception 'duplicate_share_user' using errcode = 'P0001';
  end if;

  for s in select * from jsonb_array_elements(p_shares) loop
    uid := s->>'user_id';
    if uid is null or not public.is_member_of(p_room_id, uid) then
      raise exception 'share_user_not_member' using errcode = 'P0001';
    end if;
    if (s->>'share_paise') is null or (s->>'share_paise')::bigint < 0 then
      raise exception 'bad_share' using errcode = 'P0001';
    end if;
    total := total + (s->>'share_paise')::bigint;
    any_positive := any_positive or (s->>'share_paise')::bigint > 0;
    if p_split_type = 'percent' then
      if (s->>'percent_bp') is null then raise exception 'percent_required' using errcode = 'P0001'; end if;
      bp_total := bp_total + (s->>'percent_bp')::int;
    end if;
    insert into public.expense_shares (expense_id, user_id, share_paise, percent_bp)
    values (p_expense_id, uid, (s->>'share_paise')::bigint,
            case when p_split_type = 'percent' then (s->>'percent_bp')::int end);
  end loop;

  if total <> p_amount_paise then raise exception 'shares_do_not_add_up' using errcode = 'P0001'; end if;
  if not any_positive then raise exception 'all_shares_zero' using errcode = 'P0001'; end if;
  if p_split_type = 'percent' and bp_total <> 10000 then
    raise exception 'percent_not_100' using errcode = 'P0001';
  end if;

  if p_split_type = 'items' then
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'items_required' using errcode = 'P0001';
    end if;
    for it in select * from jsonb_array_elements(p_items) loop
      pos := pos + 1;
      insert into public.expense_items (expense_id, position, name, amount_paise)
      values (p_expense_id, pos, btrim(it->>'name'), (it->>'amount_paise')::bigint)
      returning id into item_id;
      items_total := items_total + (it->>'amount_paise')::bigint;
      if jsonb_array_length(coalesce(it->'user_ids', '[]'::jsonb)) = 0 then
        raise exception 'item_needs_people' using errcode = 'P0001';
      end if;
      for uid in select jsonb_array_elements_text(it->'user_ids') loop
        if not public.is_member_of(p_room_id, uid) then
          raise exception 'share_user_not_member' using errcode = 'P0001';
        end if;
        insert into public.expense_item_people (item_id, user_id) values (item_id, uid);
      end loop;
    end loop;
    if items_total + coalesce(p_items_extra_paise, 0) <> p_amount_paise then
      raise exception 'items_do_not_add_up' using errcode = 'P0001';
    end if;
  end if;
end $$;

-- Shared by create_expense (signed-in user) and run_recurring_bills (cron, in 005).
create or replace function public._create_expense_as(
  p_actor text, p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text,
  p_shares jsonb, p_category text, p_spent_on date, p_note text,
  p_items jsonb, p_items_extra_paise bigint, p_receipt_path text, p_client_request_id uuid,
  p_recurring_bill_id uuid)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  eid uuid;
begin
  if p_client_request_id is not null then
    select id into eid from public.expenses where client_request_id = p_client_request_id and created_by = p_actor;
    if eid is not null then return eid; end if;
  end if;
  if not public.is_member_of(p_room_id, p_actor) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  if not public.is_member_of(p_room_id, p_paid_by) then raise exception 'payer_not_member' using errcode = 'P0001'; end if;
  if p_split_type = 'items' then perform public.assert_feature(p_actor, 'item_split'); end if;
  if p_receipt_path is not null then perform public.assert_feature(p_actor, 'receipt_scan'); end if;
  if p_receipt_path is not null and p_receipt_path !~ ('^' || p_room_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'bad_receipt_path' using errcode = 'P0001';
  end if;

  insert into public.expenses (room_id, paid_by, title, amount_paise, split_type, category, spent_on, note,
                               items_extra_paise, receipt_path, recurring_bill_id, client_request_id, created_by)
  values (p_room_id, p_paid_by, btrim(p_title), p_amount_paise, p_split_type, coalesce(p_category, 'other'),
          coalesce(p_spent_on, (now() at time zone 'Asia/Kolkata')::date), nullif(btrim(p_note), ''),
          case when p_split_type = 'items' then coalesce(p_items_extra_paise, 0) else 0 end,
          p_receipt_path, p_recurring_bill_id, p_client_request_id, p_actor)
  returning id into eid;

  perform public._write_expense_parts(eid, p_room_id, p_amount_paise, p_split_type, p_shares, p_items, p_items_extra_paise);

  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (p_room_id, p_actor, 'expense', btrim(p_title), eid);
  return eid;
end $$;
revoke execute on function public._create_expense_as(text, uuid, text, bigint, text, text, jsonb, text, date, text, jsonb, bigint, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public._write_expense_parts(uuid, uuid, bigint, text, jsonb, jsonb, bigint) from public, anon, authenticated;

create or replace function public.create_expense(
  p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text, p_shares jsonb,
  p_category text default 'other', p_spent_on date default null, p_note text default null,
  p_items jsonb default null, p_items_extra_paise bigint default 0, p_receipt_path text default null,
  p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  return public._create_expense_as(me, p_room_id, p_title, p_amount_paise, p_paid_by, p_split_type, p_shares,
    p_category, p_spent_on, p_note, p_items, p_items_extra_paise, p_receipt_path, p_client_request_id, null);
end $$;

create or replace function public.update_expense(
  p_expense_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text, p_shares jsonb,
  p_category text default 'other', p_spent_on date default null, p_note text default null,
  p_items jsonb default null, p_items_extra_paise bigint default 0)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  e public.expenses;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into e from public.expenses where id = p_expense_id for update;
  if e.id is null or e.deleted_at is not null then raise exception 'expense_not_found' using errcode = 'P0002'; end if;
  if e.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if not public.is_member_of(e.room_id, me) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if exists (select 1 from public.rooms where id = e.room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  if not public.is_member_of(e.room_id, p_paid_by) then raise exception 'payer_not_member' using errcode = 'P0001'; end if;
  if p_split_type = 'items' then perform public.assert_feature(me, 'item_split'); end if;

  update public.expenses set
    title = btrim(p_title), amount_paise = p_amount_paise, paid_by = p_paid_by, split_type = p_split_type,
    category = coalesce(p_category, 'other'), spent_on = coalesce(p_spent_on, e.spent_on),
    note = nullif(btrim(p_note), ''),
    items_extra_paise = case when p_split_type = 'items' then coalesce(p_items_extra_paise, 0) else 0 end,
    updated_at = now()
  where id = e.id;
  delete from public.expense_shares where expense_id = e.id;
  delete from public.expense_items where expense_id = e.id;
  perform public._write_expense_parts(e.id, e.room_id, p_amount_paise, p_split_type, p_shares, p_items, p_items_extra_paise);

  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' edited ' || btrim(p_title), e.id);
  return e.id;
end $$;

create or replace function public.delete_expense(p_expense_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  e public.expenses;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into e from public.expenses where id = p_expense_id for update;
  if e.id is null then raise exception 'expense_not_found' using errcode = 'P0002'; end if;
  if e.deleted_at is not null then return; end if;
  if e.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if exists (select 1 from public.rooms where id = e.room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  update public.expenses set deleted_at = now(), updated_at = now() where id = e.id;
  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' deleted ' || e.title, e.id);
end $$;

-- BALANCES (security_invoker: the caller's RLS applies, so you only see rooms you're in).
-- 003 replaces this view to add payments; the columns stay the same.
create or replace view public.room_balances with (security_invoker = true) as
with ledger as (
  select e.room_id, e.paid_by as user_id, e.amount_paise as paid, 0::bigint as used, 0::bigint as sent, 0::bigint as received
  from public.expenses e where e.deleted_at is null
  union all
  select e.room_id, s.user_id, 0, s.share_paise, 0, 0
  from public.expense_shares s join public.expenses e on e.id = s.expense_id where e.deleted_at is null
  union all
  select m.room_id, m.user_id, 0, 0, 0, 0 from public.room_members m
)
select room_id, user_id,
       sum(paid)::bigint as paid_paise, sum(used)::bigint as share_paise,
       sum(sent)::bigint as sent_paise, sum(received)::bigint as received_paise,
       (sum(paid) - sum(used) + sum(sent) - sum(received))::bigint as net_paise
from ledger group by room_id, user_id;

-- Everyone who appears in a room: current members (with UPI details) and former members (name only).
create or replace function public.room_people(p_room_id uuid)
returns table (user_id text, display_name text, is_member boolean, role text, joined_at timestamptz,
               upi_id text, upi_name text)
language sql stable security definer
set search_path = ''
as $$
  with ids as (
    select m.user_id from public.room_members m where m.room_id = p_room_id
    union select e.paid_by from public.expenses e where e.room_id = p_room_id
    union select s.user_id from public.expense_shares s join public.expenses e on e.id = s.expense_id where e.room_id = p_room_id
    union select msg.sender_id from public.messages msg where msg.room_id = p_room_id and msg.sender_id is not null
  )
  select p.id, p.display_name, m.user_id is not null, m.role, m.joined_at,
         case when m.user_id is not null then p.upi_id end,
         case when m.user_id is not null then p.upi_name end
  from ids join public.profiles p on p.id = ids.user_id
  left join public.room_members m on m.room_id = p_room_id and m.user_id = p.id
  where public.is_room_member(p_room_id)
$$;

-- Rooms list in one call.
create or replace function public.my_rooms()
returns table (room_id uuid, name text, emoji text, role text, member_count int,
               last_message_at timestamptz, my_net_paise bigint, archived_at timestamptz)
language sql stable
set search_path = ''
as $$
  select r.id, r.name, r.emoji, m.role,
         (select count(*)::int from public.room_members x where x.room_id = r.id),
         (select max(msg.created_at) from public.messages msg where msg.room_id = r.id),
         coalesce((select b.net_paise from public.room_balances b where b.room_id = r.id and b.user_id = m.user_id), 0),
         r.archived_at
  from public.room_members m join public.rooms r on r.id = m.room_id
  where m.user_id = public.requesting_user_id()
  order by 6 desc nulls last
$$;

-- Tell everyone when a member changes their UPI ID.
create or replace function public.on_upi_change()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if new.upi_id is distinct from old.upi_id and new.upi_id is not null then
    insert into public.messages (room_id, sender_id, kind, body)
    select m.room_id, new.id, 'system', new.display_name || ' changed their UPI ID'
    from public.room_members m join public.rooms r on r.id = m.room_id
    where m.user_id = new.id and r.archived_at is null;
  end if;
  return new;
end $$;
create trigger profiles_upi_change after update of upi_id on public.profiles
  for each row execute function public.on_upi_change();

alter publication supabase_realtime add table public.expenses;
