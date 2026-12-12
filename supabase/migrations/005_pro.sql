-- 005_pro.sql: Pro plan (Razorpay), room limit, receipts, recurring bills, reminders, charts, export.

-- SUBSCRIPTIONS (written only by the Razorpay webhook with the service role key) -------
create table public.subscriptions (
  user_id                  text primary key references public.profiles(id) on delete cascade,
  plan                     text not null default 'pro_monthly',
  status                   text not null check (status in ('created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired')),
  razorpay_subscription_id text not null unique,
  pro_until                timestamptz,          -- Pro features work until this time
  cancel_at_period_end     boolean not null default false,
  updated_at               timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
create policy subscriptions_select_own on public.subscriptions for select to authenticated
  using (user_id = public.requesting_user_id());
revoke insert, update, delete on public.subscriptions from anon, authenticated;

create table public.webhook_events (
  event_id    text primary key,                 -- Razorpay's x-razorpay-event-id header
  event       text not null,
  received_at timestamptz not null default now(),
  payload     jsonb not null
);
alter table public.webhook_events enable row level security;   -- no policies: service role only
revoke all on public.webhook_events from anon, authenticated;

create or replace function public.is_pro(p_user text)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.subscriptions s
                 where s.user_id = p_user and s.pro_until is not null and s.pro_until > now())
$$;

create or replace function public.active_room_count(p_user text)
returns int language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.room_members m join public.rooms r on r.id = m.room_id
  where m.user_id = p_user and r.archived_at is null
$$;

-- What the app calls to show the Pro badge and unlock screens.
create or replace function public.my_plan()
returns table (is_pro boolean, pro_until timestamptz, status text, cancel_at_period_end boolean, active_rooms int, room_limit int)
language sql stable security definer
set search_path = ''
as $$
  select public.is_pro(public.requesting_user_id()), s.pro_until, s.status, coalesce(s.cancel_at_period_end, false),
         public.active_room_count(public.requesting_user_id()),
         case when public.is_pro(public.requesting_user_id()) then null else 3 end
  from (select 1) one
  left join public.subscriptions s on s.user_id = public.requesting_user_id()
$$;

create or replace function public.i_am_pro()
returns boolean language sql stable security definer
set search_path = ''
as $$ select public.is_pro(public.requesting_user_id()) $$;

-- Free plan: at most 3 active rooms (created or joined). Archived rooms don't count.
create or replace function public.assert_room_slot(p_user text)
returns void language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_pro(p_user) and public.active_room_count(p_user) >= 3 then
    raise exception 'room_limit_reached' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.assert_feature(p_user text, p_feature text)
returns void language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_feature in ('item_split', 'receipt_scan', 'recurring', 'charts', 'export', 'auto_remind')
     and not public.is_pro(p_user) then
    raise exception 'pro_required' using errcode = 'P0001', detail = p_feature;
  end if;
end $$;

-- RECEIPT SCANS (counted by /api/receipt/scan, 30 a day per user) -----
create table public.receipt_scans (
  id         bigint generated always as identity primary key,
  user_id    text not null references public.profiles(id) on delete cascade,
  room_id    uuid references public.rooms(id) on delete set null,
  ok         boolean not null,
  created_at timestamptz not null default now()
);
create index receipt_scans_user_idx on public.receipt_scans (user_id, created_at desc);
alter table public.receipt_scans enable row level security;
revoke all on public.receipt_scans from anon, authenticated;

-- Receipts bucket: private, images only, 5 MB. Path is {room_id}/{uuid}.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_room_member(((storage.foldername(name))[1])::uuid));
create policy receipts_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts'
              and public.is_room_member(((storage.foldername(name))[1])::uuid)
              and public.i_am_pro());

-- AUTO REMINDERS settings and log -------------------------------------
alter table public.profiles add column auto_remind boolean not null default true,
                            add column remind_every_days int not null default 3 check (remind_every_days in (3, 7));
grant update (auto_remind, remind_every_days) on public.profiles to authenticated;

create table public.reminder_log (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.rooms(id) on delete cascade,
  from_user  text not null references public.profiles(id),   -- the Pro user who is owed
  to_user    text not null references public.profiles(id),
  amount_paise bigint not null,
  sent_at    timestamptz not null default now()
);
create index reminder_log_room_idx on public.reminder_log (room_id, sent_at desc);
alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from anon, authenticated;

-- RECURRING BILLS -----------------------------------------------------
create table public.recurring_bills (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references public.rooms(id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 80),
  amount_paise  bigint not null check (amount_paise between 1 and 100000000),
  paid_by       text not null references public.profiles(id),
  split_type    text not null check (split_type in ('equal', 'exact')),
  category      text not null default 'rent',
  day_of_month  int not null check (day_of_month between 1 and 28),
  next_run_on   date not null,
  active        boolean not null default true,
  paused_reason text,
  created_by    text not null references public.profiles(id),
  created_at    timestamptz not null default now()
);
create index recurring_bills_due_idx on public.recurring_bills (next_run_on) where active;

create table public.recurring_bill_people (
  bill_id     uuid not null references public.recurring_bills(id) on delete cascade,
  user_id     text not null references public.profiles(id),
  share_paise bigint check (share_paise >= 0),        -- null for equal split
  primary key (bill_id, user_id)
);

alter table public.expenses
  add constraint expenses_recurring_fk foreign key (recurring_bill_id) references public.recurring_bills(id) on delete set null;

alter table public.recurring_bills       enable row level security;
alter table public.recurring_bill_people enable row level security;
revoke insert, update, delete on public.recurring_bills, public.recurring_bill_people from anon, authenticated;
create policy recurring_bills_select on public.recurring_bills for select to authenticated
  using (public.is_room_member(room_id));
create policy recurring_bill_people_select on public.recurring_bill_people for select to authenticated
  using (exists (select 1 from public.recurring_bills b where b.id = bill_id and public.is_room_member(b.room_id)));

create or replace function public.next_month_day(p_from date, p_day int)
returns date language sql immutable
set search_path = ''
as $$
  select case when extract(day from p_from)::int < p_day
              then (date_trunc('month', p_from) + make_interval(days => p_day - 1))::date
              else (date_trunc('month', p_from) + interval '1 month' + make_interval(days => p_day - 1))::date end
$$;

-- p_people: [{"user_id":"..","share_paise":null}] for equal, share_paise filled for exact.
create or replace function public.create_recurring_bill(
  p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text,
  p_people jsonb, p_day_of_month int, p_category text default 'rent')
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  bid uuid; x jsonb; total bigint := 0;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.assert_feature(me, 'recurring');
  if not public.is_member_of(p_room_id, me) or not public.is_member_of(p_room_id, p_paid_by) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if p_people is null or jsonb_array_length(p_people) = 0 then raise exception 'shares_required' using errcode = 'P0001'; end if;
  insert into public.recurring_bills (room_id, title, amount_paise, paid_by, split_type, category, day_of_month, next_run_on, created_by)
  values (p_room_id, btrim(p_title), p_amount_paise, p_paid_by, p_split_type, coalesce(p_category, 'rent'), p_day_of_month,
          case when extract(day from today)::int <= p_day_of_month
               then (date_trunc('month', today) + make_interval(days => p_day_of_month - 1))::date
               else public.next_month_day(today, p_day_of_month) end, me)
  returning id into bid;
  for x in select * from jsonb_array_elements(p_people) loop
    if not public.is_member_of(p_room_id, x->>'user_id') then raise exception 'share_user_not_member' using errcode = 'P0001'; end if;
    insert into public.recurring_bill_people (bill_id, user_id, share_paise)
    values (bid, x->>'user_id', case when p_split_type = 'exact' then (x->>'share_paise')::bigint end);
    total := total + coalesce((x->>'share_paise')::bigint, 0);
  end loop;
  if p_split_type = 'exact' and total <> p_amount_paise then raise exception 'shares_do_not_add_up' using errcode = 'P0001'; end if;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' set up a monthly bill: ' || btrim(p_title));
  return bid;
end $$;

create or replace function public.set_recurring_bill_active(p_bill_id uuid, p_active boolean)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); b public.recurring_bills;
begin
  select * into b from public.recurring_bills where id = p_bill_id for update;
  if b.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if p_active then perform public.assert_feature(me, 'recurring'); end if;
  update public.recurring_bills set active = p_active, paused_reason = case when p_active then null else 'paused_by_user' end,
         next_run_on = case when p_active and next_run_on < (now() at time zone 'Asia/Kolkata')::date
                            then public.next_month_day((now() at time zone 'Asia/Kolkata')::date, day_of_month) else next_run_on end
  where id = b.id;
end $$;

create or replace function public.delete_recurring_bill(p_bill_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); b public.recurring_bills;
begin
  select * into b from public.recurring_bills where id = p_bill_id;
  if b.id is null then return; end if;
  if b.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  delete from public.recurring_bills where id = b.id;    -- bills already added stay
  insert into public.messages (room_id, sender_id, kind, body)
  values (b.room_id, me, 'system', public.display_name_of(me) || ' stopped the monthly bill: ' || b.title);
end $$;

-- Runs daily from pg_cron at 01:00 UTC (06:30 IST). Adds each due bill once (safe to rerun).
create or replace function public.run_recurring_bills()
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare
  b public.recurring_bills; ids text[]; n int; base bigint; extra bigint; shares jsonb;
  today date := (now() at time zone 'Asia/Kolkata')::date; made int := 0; why text;
begin
  for b in select * from public.recurring_bills where active and next_run_on <= today order by next_run_on for update skip locked loop
    why := null;
    if not public.is_pro(b.created_by) then why := 'pro_ended';
    elsif not public.is_member_of(b.room_id, b.created_by) or not public.is_member_of(b.room_id, b.paid_by) then why := 'member_left';
    elsif exists (select 1 from public.rooms where id = b.room_id and archived_at is not null) then why := 'room_archived';
    elsif b.split_type = 'exact' and exists (select 1 from public.recurring_bill_people p where p.bill_id = b.id
                                              and not public.is_member_of(b.room_id, p.user_id)) then why := 'member_left';
    end if;

    if why is not null then
      update public.recurring_bills set active = false, paused_reason = why where id = b.id;
      insert into public.messages (room_id, sender_id, kind, body)
      values (b.room_id, null, 'system', 'The monthly bill "' || b.title || '" is paused'
              || case why when 'pro_ended' then ' because Pro has ended for ' || public.display_name_of(b.created_by)
                          when 'member_left' then ' because someone in it left the room'
                          else '' end);
      continue;
    end if;

    if b.split_type = 'equal' then
      -- Same rule as /lib/money.ts splitEqual: sort ids by plain string order, first ones get the extra paise.
      select array_agg(p.user_id order by p.user_id collate "C") into ids
      from public.recurring_bill_people p where p.bill_id = b.id and public.is_member_of(b.room_id, p.user_id);
      n := coalesce(array_length(ids, 1), 0);
      if n = 0 then
        update public.recurring_bills set active = false, paused_reason = 'member_left' where id = b.id;
        continue;
      end if;
      base := b.amount_paise / n; extra := b.amount_paise % n;
      select jsonb_agg(jsonb_build_object('user_id', ids[i], 'share_paise', base + case when i <= extra then 1 else 0 end))
      into shares from generate_series(1, n) i;
    else
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'share_paise', p.share_paise)) into shares
      from public.recurring_bill_people p where p.bill_id = b.id;
    end if;

    perform public._create_expense_as(b.created_by, b.room_id, b.title, b.amount_paise, b.paid_by,
      b.split_type, shares, b.category, b.next_run_on, null, null, 0, null,
      md5(b.id::text || b.next_run_on::text)::uuid, b.id);
    update public.recurring_bills set next_run_on = public.next_month_day(b.next_run_on, b.day_of_month) where id = b.id;
    made := made + 1;
  end loop;
  return made;
end $$;
revoke execute on function public.run_recurring_bills() from public, anon, authenticated;

select cron.schedule('hisaab-recurring-bills', '0 1 * * *', 'select public.run_recurring_bills()');

-- CHARTS and EXPORT (Pro) ---------------------------------------------
-- My share of spending by month and category, across all my rooms (or one room).
create or replace function public.get_spending_summary(p_from date, p_to date, p_room_id uuid default null)
returns table (month date, category text, my_share_paise bigint, bills int)
language plpgsql stable security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.assert_feature(me, 'charts');
  if p_to < p_from or p_to - p_from > 366 then raise exception 'bad_date_range' using errcode = 'P0001'; end if;
  return query
    select date_trunc('month', e.spent_on)::date, e.category, sum(s.share_paise)::bigint, count(*)::int
    from public.expense_shares s join public.expenses e on e.id = s.expense_id
    where s.user_id = me and e.deleted_at is null and e.spent_on between p_from and p_to
      and (p_room_id is null or e.room_id = p_room_id)
      and public.is_member_of(e.room_id, me)
    group by 1, 2 order by 1, 2;
end $$;

-- Every bill and payment in a room, for the PDF and CSV export.
create or replace function public.get_room_export(p_room_id uuid)
returns table (kind text, happened_on date, title text, category text, amount_paise bigint,
               paid_by_name text, to_name text, my_share_paise bigint, status text, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.assert_feature(me, 'export');
  if not public.is_member_of(p_room_id, me) then raise exception 'not_a_member' using errcode = '42501'; end if;
  return query
    select 'bill'::text, e.spent_on, e.title, e.category, e.amount_paise, public.display_name_of(e.paid_by), null::text,
           coalesce((select s.share_paise from public.expense_shares s where s.expense_id = e.id and s.user_id = me), 0),
           null::text, e.created_at
    from public.expenses e where e.room_id = p_room_id and e.deleted_at is null
    union all
    select 'payment', (p.created_at at time zone 'Asia/Kolkata')::date, coalesce(p.note, p.method), null, p.amount_paise,
           public.display_name_of(p.from_user), public.display_name_of(p.to_user), null, p.status, p.created_at
    from public.payments p where p.room_id = p_room_id and p.status in ('confirmed', 'pending')
    order by 10;
end $$;

-- Internal helpers are not callable from the app.
revoke execute on function public.is_pro(text) from public, anon, authenticated;
revoke execute on function public.active_room_count(text) from public, anon, authenticated;
revoke execute on function public.assert_room_slot(text) from public, anon, authenticated;
revoke execute on function public.assert_feature(text, text) from public, anon, authenticated;
revoke execute on function public.is_member_of(uuid, text) from public, anon, authenticated;
revoke execute on function public.gen_invite_code() from public, anon, authenticated;
revoke execute on function public.display_name_of(text) from public, anon, authenticated;
