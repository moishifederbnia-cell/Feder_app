-- ===================== part40_audience.sql (21.12.26) =====================
-- "למי להציג" לכל נושא: לקוח בלבד / אדריכלית בלבד / שניהם. נאכף בשרת. לא מוחק נתונים. בטוח להרצה חוזרת.
alter table resp_items add column if not exists audience text;
do $$ begin
  alter table resp_items add constraint resp_items_audience_check check (audience in ('client','architect','both'));
exception when duplicate_object then null; end $$;
-- נושאים קיימים: לפי מי שבאחריות (פעם אחת)
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'resp_audience_v1') then
    update resp_items set audience = case grp when 'architect' then 'architect' when 'office' then null else 'client' end where audience is null;
    insert into sec_migrations(key) values ('resp_audience_v1');
  end if;
end $$;
-- נושא חדש בלי בחירה (למשל מהבוט): לפי מי שבאחריות. פרסום עדיין רק בפעולה מפורשת.
create or replace function resp_default_audience() returns trigger
language plpgsql set search_path = public as
$$ begin
  if new.audience is null and new.grp in ('client','client_supply','architect') then
    new.audience := case when new.grp = 'architect' then 'architect' else 'client' end;
  end if;
  return new;
end $$;
drop trigger if exists resp_items_audience on resp_items;
create trigger resp_items_audience before insert on resp_items for each row execute function resp_default_audience();
revoke execute on function resp_default_audience() from public, anon, authenticated;

create or replace function my_open_item(rid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from resp_items i where i.id = rid and i.published and my_client_project(i.project_id)
     and ((my_role() = 'client' and i.audience in ('client','both')) or (my_role() = 'architect' and i.audience in ('architect','both')))) $$;

create or replace function notify_open_item() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.published and not coalesce(new.done,false) and new.audience is not null
     and (tg_op = 'INSERT' or not old.published or new.audience is distinct from old.audience) then
    insert into reminders (user_id, ref, title, body, remind_at)
    select c.user_id, 'open:' || new.id || ':' || p.role, 'כדי שנוכל להתקדם', new.item || coalesce(' · עד ' || to_char(new.due, 'DD.MM'), ''), now()
    from client_projects c join profiles p on p.id = c.user_id
    where c.project_id = new.project_id and c.access = 'active' and (c.access_until is null or c.access_until >= current_date)
      and ((p.role = 'client' and new.audience in ('client','both')) or (p.role = 'architect' and new.audience in ('architect','both')))
      and (tg_op = 'INSERT' or not old.published or not ((p.role = 'client' and old.audience in ('client','both')) or (p.role = 'architect' and old.audience in ('architect','both'))));
  end if;
  return new;
end $$;
drop trigger if exists open_item_notify on resp_items;
create trigger open_item_notify after insert or update of published, audience on resp_items for each row execute function notify_open_item();
revoke execute on function notify_open_item() from public, anon, authenticated;

create or replace function remind_open_items() returns int
language plpgsql security definer set search_path = public as
$$ declare n int; d date := (now() at time zone 'Asia/Jerusalem')::date; begin
  with l as (
    update resp_items set reminded_at = now()
    where published and audience is not null and not coalesce(done,false) and due < d and (reminded_at is null or reminded_at < now() - interval '70 hours') returning *)
  insert into reminders (user_id, ref, title, body, remind_at)
  select c.user_id, 'open:' || l.id || ':' || d, 'תזכורת: כדי שנוכל להתקדם', l.item, now()
  from l join client_projects c on c.project_id = l.project_id and c.access = 'active' and (c.access_until is null or c.access_until >= d)
  join profiles p on p.id = c.user_id and ((p.role = 'client' and l.audience in ('client','both')) or (p.role = 'architect' and l.audience in ('architect','both')));
  get diagnostics n = row_count; return n;
end $$;
revoke execute on function remind_open_items() from public, anon, authenticated;
