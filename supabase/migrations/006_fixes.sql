-- 006_fixes.sql: Security, data-integrity, and cron isolation fixes.

-- 1. Fix #1: Signed-out callers cannot pause or delete recurring bills.
create or replace function public.set_recurring_bill_active(p_bill_id uuid, p_active boolean)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); b public.recurring_bills;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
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
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into b from public.recurring_bills where id = p_bill_id;
  if b.id is null then return; end if;
  if b.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  delete from public.recurring_bills where id = b.id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (b.room_id, me, 'system', public.display_name_of(me) || ' stopped the monthly bill: ' || b.title);
end $$;

revoke execute on function public.set_recurring_bill_active(uuid, boolean) from public, anon;
revoke execute on function public.delete_recurring_bill(uuid) from public, anon;

-- 2. Fix #2 & #12: Validate recurring bill category & exact shares at creation,
--    pause equal-split recurring bills when a member leaves, and isolate errors per bill in cron.
alter table public.recurring_bills
  add constraint recurring_bills_category_chk
  check (category in ('food', 'travel', 'stay', 'rent', 'utilities', 'groceries', 'shopping', 'fun', 'other'));

create or replace function public.create_recurring_bill(
  p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text,
  p_people jsonb, p_day_of_month int, p_category text default 'rent')
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  bid uuid; x jsonb; total bigint := 0; sp bigint;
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
    sp := null;
    if p_split_type = 'exact' then
      if (x->>'share_paise') is null or (x->>'share_paise')::bigint < 0 then
        raise exception 'bad_share' using errcode = 'P0001';
      end if;
      sp := (x->>'share_paise')::bigint;
      total := total + sp;
    end if;
    insert into public.recurring_bill_people (bill_id, user_id, share_paise)
    values (bid, x->>'user_id', sp);
  end loop;
  if p_split_type = 'exact' and total <> p_amount_paise then raise exception 'shares_do_not_add_up' using errcode = 'P0001'; end if;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' set up a monthly bill: ' || btrim(p_title));
  return bid;
end $$;

create or replace function public.run_recurring_bills()
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare
  b public.recurring_bills; ids text[]; n int; base bigint; extra bigint; shares jsonb;
  today date := (now() at time zone 'Asia/Kolkata')::date; made int := 0; why text;
begin
  for b in select * from public.recurring_bills where active and next_run_on <= today order by next_run_on for update skip locked loop
    begin
      why := null;
      if not public.is_pro(b.created_by) then why := 'pro_ended';
      elsif not public.is_member_of(b.room_id, b.created_by) or not public.is_member_of(b.room_id, b.paid_by) then why := 'member_left';
      elsif exists (select 1 from public.rooms where id = b.room_id and archived_at is not null) then why := 'room_archived';
      elsif exists (select 1 from public.recurring_bill_people p where p.bill_id = b.id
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
    exception when others then
      update public.recurring_bills set active = false, paused_reason = 'error' where id = b.id;
    end;
  end loop;
  return made;
end $$;
revoke execute on function public.run_recurring_bills() from public, anon, authenticated;

-- 3. Fix #4: Prevent former room members from deleting their old bills.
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
  if not public.is_member_of(e.room_id, me) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if exists (select 1 from public.rooms where id = e.room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  update public.expenses set deleted_at = now(), updated_at = now() where id = e.id;
  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' deleted ' || e.title, e.id);
end $$;

-- 4. Fix #5: Reject payment confirmation in archived rooms, and block archiving while payments are pending.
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
  if exists (select 1 from public.rooms where id = p.room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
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

create or replace function public.archive_room(p_room_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if exists (select 1 from public.room_members m where m.room_id = p_room_id
             and abs(public.net_in_room(p_room_id, m.user_id)) >= 100) then
    raise exception 'room_not_settled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where room_id = p_room_id and status = 'pending') then
    raise exception 'room_not_settled' using errcode = 'P0001';
  end if;
  update public.rooms set archived_at = coalesce(archived_at, now()) where id = p_room_id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' archived the room');
end $$;

-- 5. Fix #6: Allow editing bills that include a departed member who is already on that bill.
create or replace function public._write_expense_parts(
  p_expense_id uuid, p_room_id uuid, p_amount_paise bigint, p_split_type text,
  p_shares jsonb, p_items jsonb, p_items_extra_paise bigint)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s jsonb; it jsonb; uid text; total bigint := 0; bp_total int := 0;
  any_positive boolean := false; items_total bigint := 0; pos int := 0; item_id uuid;
  existing_users text[];
begin
  select coalesce(array_agg(distinct u), '{}'::text[]) into existing_users
  from (
    select user_id as u from public.expense_shares where expense_id = p_expense_id
    union
    select ip.user_id from public.expense_item_people ip
    join public.expense_items i on i.id = ip.item_id
    where i.expense_id = p_expense_id
  ) t;

  delete from public.expense_shares where expense_id = p_expense_id;
  delete from public.expense_items where expense_id = p_expense_id;

  if p_shares is null or jsonb_typeof(p_shares) <> 'array' or jsonb_array_length(p_shares) = 0 then
    raise exception 'shares_required' using errcode = 'P0001';
  end if;

  for s in select * from jsonb_array_elements(p_shares) loop
    uid := s->>'user_id';
    if uid is null or (not public.is_member_of(p_room_id, uid) and not (uid = any(existing_users))) then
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
        if not public.is_member_of(p_room_id, uid) and not (uid = any(existing_users)) then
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
revoke execute on function public._write_expense_parts(uuid, uuid, bigint, text, jsonb, jsonb, bigint) from public, anon, authenticated;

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
  if not public.is_member_of(e.room_id, p_paid_by) and p_paid_by <> e.paid_by then
    raise exception 'payer_not_member' using errcode = 'P0001';
  end if;
  if p_split_type = 'items' then perform public.assert_feature(me, 'item_split'); end if;

  update public.expenses set
    title = btrim(p_title), amount_paise = p_amount_paise, paid_by = p_paid_by, split_type = p_split_type,
    category = coalesce(p_category, 'other'), spent_on = coalesce(p_spent_on, e.spent_on),
    note = nullif(btrim(p_note), ''),
    items_extra_paise = case when p_split_type = 'items' then coalesce(p_items_extra_paise, 0) else 0 end,
    updated_at = now()
  where id = e.id;
  perform public._write_expense_parts(e.id, e.room_id, p_amount_paise, p_split_type, p_shares, p_items, p_items_extra_paise);

  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' edited ' || btrim(p_title), e.id);
  return e.id;
end $$;

-- 6. Fix #8: Force server timestamp on messages so chat rate limit cannot be bypassed.
create or replace function public.limit_message_rate()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  if new.kind = 'text' and new.sender_id is not null and
     (select count(*) from public.messages
      where sender_id = new.sender_id and kind = 'text' and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too_many_messages' using errcode = 'P0001';
  end if;
  return new;
end $$;
