-- 010_edit_recurring.sql: the person who set up a monthly bill can change it.
-- Bills already added to the room stay as they were.

create or replace function public.update_recurring_bill(
  p_bill_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text,
  p_people jsonb, p_day_of_month int, p_category text default 'rent')
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  b public.recurring_bills; x jsonb; total bigint := 0; sp bigint; next_on date;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into b from public.recurring_bills where id = p_bill_id for update;
  if b.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if not public.is_member_of(b.room_id, me) or not public.is_member_of(b.room_id, p_paid_by) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if p_people is null or jsonb_array_length(p_people) = 0 then raise exception 'shares_required' using errcode = 'P0001'; end if;

  -- A new day keeps the month the bill was next due in, so a month that has
  -- already been added is never added again.
  next_on := b.next_run_on;
  if p_day_of_month <> b.day_of_month then
    next_on := (date_trunc('month', b.next_run_on) + make_interval(days => p_day_of_month - 1))::date;
    if next_on < today then next_on := public.next_month_day(today, p_day_of_month); end if;
  end if;

  update public.recurring_bills
  set title = btrim(p_title), amount_paise = p_amount_paise, paid_by = p_paid_by, split_type = p_split_type,
      category = coalesce(p_category, 'rent'), day_of_month = p_day_of_month, next_run_on = next_on
  where id = b.id;

  delete from public.recurring_bill_people where bill_id = b.id;
  for x in select * from jsonb_array_elements(p_people) loop
    if not public.is_member_of(b.room_id, x->>'user_id') then raise exception 'share_user_not_member' using errcode = 'P0001'; end if;
    sp := null;
    if p_split_type = 'exact' then
      if (x->>'share_paise') is null or (x->>'share_paise')::bigint < 0 then
        raise exception 'bad_share' using errcode = 'P0001';
      end if;
      sp := (x->>'share_paise')::bigint;
      total := total + sp;
    end if;
    insert into public.recurring_bill_people (bill_id, user_id, share_paise)
    values (b.id, x->>'user_id', sp);
  end loop;
  if p_split_type = 'exact' and total <> p_amount_paise then raise exception 'shares_do_not_add_up' using errcode = 'P0001'; end if;

  insert into public.messages (room_id, sender_id, kind, body)
  values (b.room_id, me, 'system', public.display_name_of(me) || ' changed the monthly bill: ' || btrim(p_title));
end $$;

revoke execute on function public.update_recurring_bill(uuid, text, bigint, text, text, jsonb, int, text) from public, anon;
grant execute on function public.update_recurring_bill(uuid, text, bigint, text, text, jsonb, int, text) to authenticated;
