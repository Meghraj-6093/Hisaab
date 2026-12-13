-- 007_phase1_fixes.sql: Fix stuck-room member balances, pending payments, advisory locks, and recurring error messages.

-- 1. update_expense: for every non-member on the bill (before or after), (paid - share) must stay identical.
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
  old_shares jsonb;
  uid text;
  old_delta bigint;
  new_delta bigint;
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

  select coalesce(jsonb_object_agg(s.user_id, s.share_paise), '{}'::jsonb)
  into old_shares
  from public.expense_shares s
  where s.expense_id = e.id;

  update public.expenses set
    title = btrim(p_title), amount_paise = p_amount_paise, paid_by = p_paid_by, split_type = p_split_type,
    category = coalesce(p_category, 'other'), spent_on = coalesce(p_spent_on, e.spent_on),
    note = nullif(btrim(p_note), ''),
    items_extra_paise = case when p_split_type = 'items' then coalesce(p_items_extra_paise, 0) else 0 end,
    updated_at = now()
  where id = e.id;

  perform public._write_expense_parts(e.id, e.room_id, p_amount_paise, p_split_type, p_shares, p_items, p_items_extra_paise);

  for uid in
    select distinct u from (
      select e.paid_by as u
      union all
      select p_paid_by as u
      union all
      select jsonb_object_keys(old_shares) as u
      union all
      select s.user_id as u from public.expense_shares s where s.expense_id = e.id
    ) t
    where u is not null and not public.is_member_of(e.room_id, u)
  loop
    old_delta := (case when e.paid_by = uid then e.amount_paise else 0 end)
                 - coalesce((old_shares ->> uid)::bigint, 0);
    new_delta := (case when p_paid_by = uid then p_amount_paise else 0 end)
                 - coalesce((select s.share_paise from public.expense_shares s where s.expense_id = e.id and s.user_id = uid), 0);
    if old_delta <> new_delta then
      raise exception 'member_left_bill' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' edited ' || btrim(p_title), e.id);
  return e.id;
end $$;

-- 2. delete_expense: refuse with member_left_bill if any non-member has non-zero (paid - share) on this bill.
create or replace function public.delete_expense(p_expense_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  e public.expenses;
  uid text;
  delta bigint;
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

  for uid in
    select distinct u from (
      select e.paid_by as u
      union all
      select s.user_id as u from public.expense_shares s where s.expense_id = e.id
    ) t
    where u is not null and not public.is_member_of(e.room_id, u)
  loop
    delta := (case when e.paid_by = uid then e.amount_paise else 0 end)
             - coalesce((select s.share_paise from public.expense_shares s where s.expense_id = e.id and s.user_id = uid), 0);
    if delta <> 0 then
      raise exception 'member_left_bill' using errcode = 'P0001';
    end if;
  end loop;

  update public.expenses set deleted_at = now(), updated_at = now() where id = e.id;
  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' deleted ' || e.title, e.id);
end $$;

-- 3. leave_room, remove_member, delete_my_account: refuse with pending_payment if person has pending sent/received payments.
create or replace function public.remove_member(p_room_id uuid, p_user text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if p_user = me then raise exception 'use_leave_room' using errcode = 'P0001'; end if;
  if not public.is_member_of(p_room_id, p_user) then raise exception 'not_a_member' using errcode = 'P0001'; end if;
  if exists (select 1 from public.payments where room_id = p_room_id and status = 'pending' and (from_user = p_user or to_user = p_user)) then
    raise exception 'pending_payment' using errcode = 'P0001';
  end if;
  if abs(public.net_in_room(p_room_id, p_user)) >= 100 then raise exception 'member_not_settled' using errcode = 'P0001'; end if;
  delete from public.room_members where room_id = p_room_id and user_id = p_user;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' removed ' || public.display_name_of(p_user));
end $$;

create or replace function public.leave_room(p_room_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  was_owner boolean; heir text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select role = 'owner' into was_owner from public.room_members where room_id = p_room_id and user_id = me;
  if was_owner is null then raise exception 'not_a_member' using errcode = 'P0001'; end if;
  if exists (select 1 from public.payments where room_id = p_room_id and status = 'pending' and (from_user = me or to_user = me)) then
    raise exception 'pending_payment' using errcode = 'P0001';
  end if;
  if abs(public.net_in_room(p_room_id, me)) >= 100 then raise exception 'not_settled' using errcode = 'P0001'; end if;
  delete from public.room_members where room_id = p_room_id and user_id = me;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' left');
  if was_owner then
    select user_id into heir from public.room_members where room_id = p_room_id order by joined_at, user_id limit 1;
    if heir is null then
      update public.rooms set archived_at = now() where id = p_room_id;
    else
      update public.room_members set role = 'owner' where room_id = p_room_id and user_id = heir;
      insert into public.messages (room_id, sender_id, kind, body)
      values (p_room_id, null, 'system', public.display_name_of(heir) || ' is now the room owner');
    end if;
  end if;
end $$;

create or replace function public.delete_my_account()
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); rid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if exists (select 1 from public.payments where status = 'pending' and (from_user = me or to_user = me)) then
    raise exception 'pending_payment' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.room_members m where m.user_id = me
             and abs(public.net_in_room(m.room_id, me)) >= 100) then
    raise exception 'not_settled' using errcode = 'P0001';
  end if;
  for rid in select room_id from public.room_members where user_id = me loop
    perform public.leave_room(rid);
  end loop;
  delete from public.push_tokens where user_id = me;
  update public.profiles set display_name = 'Deleted user', upi_id = null, upi_name = null, deleted_at = now()
  where id = me;
end $$;

-- 4. confirm_payment: accepting requires both to be members, OR confirming a settle payment towards 0 for an already-stuck former member.
create or replace function public.confirm_payment(p_payment_id uuid, p_accepted boolean)
returns text language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  p public.payments; new_status text;
  from_member boolean; to_member boolean;
  former_net bigint;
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

  if p_accepted then
    from_member := public.is_member_of(p.room_id, p.from_user);
    to_member := public.is_member_of(p.room_id, p.to_user);
    if not from_member and not to_member then
      raise exception 'not_a_member' using errcode = '42501';
    end if;
    if not from_member then
      former_net := public.net_in_room(p.room_id, p.from_user);
      if not (former_net < 0 and p.amount_paise <= -former_net) then
        raise exception 'not_a_member' using errcode = '42501';
      end if;
    end if;
    if not to_member then
      former_net := public.net_in_room(p.room_id, p.to_user);
      if not (former_net > 0 and p.amount_paise <= former_net) then
        raise exception 'not_a_member' using errcode = '42501';
      end if;
    end if;
  end if;

  update public.payments set status = new_status, decided_at = now() where id = p.id;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p.room_id, me, 'system',
          public.display_name_of(me) ||
          case when p_accepted then ' confirmed the payment from ' else ' did not receive the payment from ' end ||
          public.display_name_of(p.from_user), p.id);
  return new_status;
end $$;

-- 5. record_payment & record_cash_received: allow settling an already-stuck former member, only towards 0 and not past it.
create or replace function public.record_payment(
  p_room_id uuid, p_to_user text, p_amount_paise bigint, p_method text,
  p_note text default null, p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  pid uuid; prof public.profiles;
  me_member boolean; to_member boolean;
  former_net bigint;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_client_request_id is not null then
    select id into pid from public.payments where client_request_id = p_client_request_id and created_by = me;
    if pid is not null then return pid; end if;
  end if;
  me_member := public.is_member_of(p_room_id, me);
  to_member := public.is_member_of(p_room_id, p_to_user);
  if not me_member and not to_member then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;

  if not me_member then
    former_net := public.net_in_room(p_room_id, me);
    if former_net >= 0 then raise exception 'not_a_member' using errcode = '42501'; end if;
    if p_amount_paise > -former_net then raise exception 'overpay_former_member' using errcode = 'P0001'; end if;
  end if;
  if not to_member then
    former_net := public.net_in_room(p_room_id, p_to_user);
    if former_net <= 0 then raise exception 'not_a_member' using errcode = '42501'; end if;
    if p_amount_paise > former_net then raise exception 'overpay_former_member' using errcode = 'P0001'; end if;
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

create or replace function public.record_cash_received(
  p_room_id uuid, p_from_user text, p_amount_paise bigint, p_note text default null, p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  pid uuid;
  former_net bigint;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_client_request_id is not null then
    select id into pid from public.payments where client_request_id = p_client_request_id and created_by = me;
    if pid is not null then return pid; end if;
  end if;
  if not public.is_member_of(p_room_id, me) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  if not public.is_member_of(p_room_id, p_from_user) then
    former_net := public.net_in_room(p_room_id, p_from_user);
    if former_net >= 0 then raise exception 'not_a_member' using errcode = '42501'; end if;
    if p_amount_paise > -former_net then raise exception 'overpay_former_member' using errcode = 'P0001'; end if;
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

-- 6. Recurring bill error: post system message in room when exception handler pauses a bill.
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
      insert into public.messages (room_id, sender_id, kind, body)
      values (b.room_id, null, 'system', 'The monthly bill "' || b.title || '" is paused because it could not be added. Turn it on to try again.');
    end;
  end loop;
  return made;
end $$;
revoke execute on function public.run_recurring_bills() from public, anon, authenticated;

-- 7. Race-proof room limit and receipt scan limit using per-user advisory transaction locks.
create or replace function public.assert_room_slot(p_user text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('room_slot:' || p_user));
  if not public.is_pro(p_user) and public.active_room_count(p_user) >= 3 then
    raise exception 'room_limit_reached' using errcode = 'P0001';
  end if;
end $$;
revoke execute on function public.assert_room_slot(text) from public, anon, authenticated;

create or replace function public.claim_receipt_scan(p_user text, p_room_id uuid, p_limit int default 30)
returns table (scan_id bigint, scans_left int)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  used int;
  sid bigint;
begin
  perform pg_advisory_xact_lock(hashtext('receipt_scan:' || p_user));
  select count(*)::int into used
  from public.receipt_scans
  where user_id = p_user and created_at >= now() - interval '24 hours';
  if used >= p_limit then
    raise exception 'scan_limit_reached' using errcode = 'P0001';
  end if;
  insert into public.receipt_scans (user_id, room_id, ok)
  values (p_user, p_room_id, false)
  returning id into sid;
  return query select sid, greatest(0, p_limit - used - 1);
end $$;
revoke execute on function public.claim_receipt_scan(text, uuid, int) from public, anon, authenticated;
