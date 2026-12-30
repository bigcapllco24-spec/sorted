-- Food left over in a home's fridge. The cook says it in a voice note, Sorted reads it back, and
-- only the cook's yes puts it here. Each dish leaves by itself a day after it was cooked.
create table public.fridge_leftovers (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  dish_id text references public.dishes (id) on delete set null,
  home_dish_id uuid references public.home_dishes (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 60),
  level text check (level in ('little', 'half', 'lots')),
  people int check (people between 1 and 50),
  pieces int check (pieces between 1 and 200),
  cooked_on date,
  meal text check (meal in ('breakfast', 'lunch', 'dinner')),
  added_by uuid references public.cooks (id) on delete set null,
  added_at timestamptz not null default now(),
  good_until timestamptz not null,
  removed_at timestamptz
);
-- One row a dish while it is in the fridge.
create unique index fridge_leftovers_one on public.fridge_leftovers (household_id, lower(name)) where removed_at is null;

alter table public.fridge_leftovers enable row level security;
create policy "members read their fridge" on public.fridge_leftovers
  for select to authenticated using (private.is_member(household_id));
revoke all on public.fridge_leftovers from anon, authenticated;
grant select on public.fridge_leftovers to authenticated;
grant select, insert, update, delete on public.fridge_leftovers to service_role;

/* After the cook's yes. p_left: [{name, dish_id, home_dish_id, cooked_on, meal, amount: {level, people, count}}]; p_gone: names. */
create or replace function public.bot_save_leftovers(p_household uuid, p_left jsonb, p_gone text[])
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  x jsonb;
  v_name text;
  v_on date;
  v_meal text;
  v_until timestamptz;
begin
  update public.fridge_leftovers r set removed_at = now()
  where r.household_id = p_household and r.removed_at is null
    and (r.good_until <= now() or lower(r.name) in (select lower(trim(g)) from unnest(coalesce(p_gone, '{}')) g));
  for x in select e from jsonb_array_elements(coalesce(p_left, '[]'::jsonb)) e loop
    v_name := left(trim(x ->> 'name'), 60);
    continue when coalesce(v_name, '') = '';
    v_on := (x ->> 'cooked_on')::date;
    v_meal := x ->> 'meal';
    -- A day after that meal, and never before today ends. Not known when it was cooked: a day from now.
    v_until := case when v_on is null then now() + interval '24 hours'
      else greatest(
        ((v_on + 1) + case v_meal when 'breakfast' then time '10:00' when 'lunch' then time '15:00' else time '23:00' end) at time zone 'Asia/Kolkata',
        (private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata') end;
    insert into public.fridge_leftovers as r (household_id, dish_id, home_dish_id, name, level, people, pieces, cooked_on, meal, added_by, good_until)
    values (
      p_household,
      (select d.id from public.dishes d where d.id = x ->> 'dish_id'),
      (select h.id from public.home_dishes h where h.id = (x ->> 'home_dish_id')::uuid and h.household_id = p_household),
      v_name, x #>> '{amount,level}', (x #>> '{amount,people}')::int, (x #>> '{amount,count}')::int, v_on, v_meal,
      (select l.cook_id from public.links l where l.household_id = p_household and l.status = 'active' limit 1),
      v_until)
    on conflict (household_id, lower(name)) where removed_at is null do update set
      dish_id = excluded.dish_id, home_dish_id = excluded.home_dish_id, level = excluded.level, people = excluded.people, pieces = excluded.pieces,
      -- Said again the next day: it is still the same old food, so the time it has left does not start over.
      cooked_on = coalesce(excluded.cooked_on, r.cooked_on), meal = coalesce(excluded.meal, r.meal), added_at = now(), added_by = excluded.added_by,
      good_until = case when excluded.cooked_on is null then r.good_until else excluded.good_until end;
  end loop;
end;
$$;
revoke execute on function public.bot_save_leftovers(uuid, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.bot_save_leftovers(uuid, jsonb, text[]) to service_role;

create or replace function private.fridge(p_household uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'name', r.name, 'dish_id', r.dish_id, 'home_dish_id', r.home_dish_id, 'cooked_on', r.cooked_on, 'meal', r.meal,
    'amount', jsonb_build_object('level', r.level, 'people', r.people, 'count', r.pieces),
    'added_at', r.added_at, 'added_by', (select l.cook_name from public.links l where l.household_id = p_household and l.cook_id = r.added_by limit 1), 'good_until', r.good_until)
    order by r.good_until, r.added_at, r.name), '[]'::jsonb)
  from public.fridge_leftovers r
  where r.household_id = p_household and r.removed_at is null and r.good_until > now()
$$;
revoke execute on function private.fridge(uuid) from public, anon, authenticated;

-- As in 20261227100000, with the fridge.
create or replace function public.home_facts(p_household uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare f jsonb := private.home_facts_core(p_household);
begin
  if jsonb_typeof(f -> 'household') = 'object' then
    f := jsonb_set(f, '{household,created_at}', coalesce(
      (select to_jsonb(h.created_at) from public.households h where h.id = p_household), 'null'::jsonb));
    f := f || jsonb_build_object('away', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'member_id', a.member_id, 'name', m.username, 'from', a.from_date, 'back', a.back_date) order by a.from_date)
      from public.member_away a join public.members m on m.id = a.member_id
      where a.household_id = p_household and a.back_date > private.today_ist()), '[]'::jsonb));
  end if;
  if jsonb_typeof(f -> 'meals') = 'array' then
    f := jsonb_set(f, '{meals}', private.with_confirmed(f -> 'meals'));
  end if;
  if jsonb_typeof(f -> 'cook') = 'object' then
    f := jsonb_set(f, '{cook,gender}', coalesce(
      (select to_jsonb(l.cook_gender) from public.links l where l.household_id = p_household and l.status = 'active' limit 1), 'null'::jsonb));
    f := jsonb_set(f, '{cook,language}', coalesce(
      (select to_jsonb(c.language) from public.cooks c where c.id = (f -> 'cook' ->> 'id')::uuid), '"hinglish"'::jsonb));
  end if;
  if jsonb_typeof(f -> 'schedule') = 'object' then
    f := jsonb_set(f, '{schedule,extra_dates}', coalesce(
      (select to_jsonb(l.extra_dates::text[]) from public.links l where l.household_id = p_household and l.status = 'active' limit 1), '[]'::jsonb));
  end if;
  if jsonb_typeof(f -> 'list') = 'array' then
    f := jsonb_set(f, '{list}', coalesce((
      select jsonb_agg(e || jsonb_build_object('waiting', s.id is not null and s.approved_at is null) order by t.ord)
      from jsonb_array_elements(f -> 'list') with ordinality as t(e, ord)
      left join public.shopping_items s on s.id = (e ->> 'id')::uuid), '[]'::jsonb));
  end if;
  if jsonb_typeof(f -> 'household') = 'object' then
    f := f || jsonb_build_object('fridge', private.fridge(p_household));
  end if;
  return f;
end;
$$;
