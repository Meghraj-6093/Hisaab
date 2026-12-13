-- 011_budgets.sql: a monthly limit per category, checked against my share of room
-- bills. One limit repeats every month. Also lets the charts cover all time.

create table public.budgets (
  user_id     text not null references public.profiles(id) on delete cascade,
  category    text not null check (category in ('food', 'travel', 'stay', 'rent', 'utilities', 'groceries', 'shopping', 'fun', 'other')),
  limit_paise bigint not null check (limit_paise between 100 and 1000000000),
  updated_at  timestamptz not null default now(),
  primary key (user_id, category)
);

alter table public.budgets enable row level security;
create policy budgets_select_own on public.budgets for select to authenticated
  using (user_id = public.requesting_user_id());
revoke all on public.budgets from anon, authenticated;
grant select on public.budgets to authenticated;

-- A null limit removes the budget.
create or replace function public.set_budget(p_category text, p_limit_paise bigint)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles p where p.id = me and p.deleted_at is null) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  if p_limit_paise is null then
    delete from public.budgets where user_id = me and category = p_category;
    return;
  end if;
  insert into public.budgets (user_id, category, limit_paise)
  values (me, p_category, p_limit_paise)
  on conflict (user_id, category) do update set limit_paise = excluded.limit_paise, updated_at = now();
end $$;

revoke execute on function public.set_budget(text, bigint) from public, anon;
grant execute on function public.set_budget(text, bigint) to authenticated;

-- Deleting an account keeps an anonymous profile row, so remove its budgets here.
create or replace function public.clear_budgets_of_deleted()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.budgets where user_id = new.id;
  return new;
end $$;

revoke execute on function public.clear_budgets_of_deleted() from public, anon, authenticated;

create trigger profiles_clear_budgets after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null)
  execute function public.clear_budgets_of_deleted();

-- Same as before, but the range can be longer than a year ("All time").
create or replace function public.get_spending_summary(p_from date, p_to date, p_room_id uuid default null)
returns table (month date, category text, my_share_paise bigint, bills int)
language plpgsql stable security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_to < p_from or p_to - p_from > 36600 then raise exception 'bad_date_range' using errcode = 'P0001'; end if;
  return query
    select date_trunc('month', e.spent_on)::date, e.category, sum(s.share_paise)::bigint, count(*)::int
    from public.expense_shares s join public.expenses e on e.id = s.expense_id
    where s.user_id = me and e.deleted_at is null and e.spent_on between p_from and p_to
      and (p_room_id is null or e.room_id = p_room_id)
      and public.is_member_of(e.room_id, me)
    group by 1, 2 order by 1, 2;
end $$;
