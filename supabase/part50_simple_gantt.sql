-- ===================== backup_before_v81.sql (29.12.26) =====================
-- גיבוי חד-פעמי לפני גרסה 81: עותק של כל טבלאות public, ההרשאות (policies) וקוד הפונקציות,
-- בסכמה backup_v80 בתוך אותו מסד נתונים. רץ פעם אחת בלבד (אם הסכמה קיימת, לא נוגע).
-- אין גישה לאף משתמש באפליקציה. שחזור: supabase/restore_from_backup_v80.sql
do $$ declare t record; begin
  if exists (select 1 from pg_namespace where nspname = 'backup_v80') then return; end if;
  create schema backup_v80;
  revoke all on schema backup_v80 from public, anon, authenticated;
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('create table backup_v80.%I as table public.%I', t.tablename, t.tablename);
  end loop;
  create table backup_v80._policies as select * from pg_policies where schemaname in ('public','storage');
  create table backup_v80._functions as
    select p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f';
  create table backup_v80._counts as select 'x'::text as tbl, 0::bigint as n limit 0;
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('insert into backup_v80._counts select %L, count(*) from public.%I', t.tablename, t.tablename);
  end loop;
  create table backup_v80._taken_at as select now() as at;
  revoke all on all tables in schema backup_v80 from public, anon, authenticated;
end $$;
-- בלי גיבוי שלם, שום דבר אחרי השורה הזו לא רץ
do $$ declare c record; m bigint; begin
  if not exists (select 1 from backup_v80._taken_at) then raise exception 'backup_v80 missing'; end if;
  for c in select * from backup_v80._counts loop
    execute format('select count(*) from backup_v80.%I', c.tbl) into m;
    if m <> c.n then raise exception 'backup_v80.% incomplete', c.tbl; end if;
  end loop;
end $$;

-- v81: גאנט פשוט (בקשה 44) – רשימת ביצוע לכל שלב, חסימה, חיבור לתשלום, סיכום שבועי לשותפים
alter table sched_rows add column if not exists checklist jsonb not null default '[]'::jsonb;
alter table sched_rows add column if not exists blocker text;
alter table sched_rows add column if not exists blocker_owner text;
alter table sched_rows add column if not exists blocker_due date;
-- שליחת סיכום שבועי לאבי ולאמתי (שותפים) בפעמון
create or replace function send_weekly_summary(pid uuid, body text) returns int
language plpgsql security definer set search_path = public as
$$ declare n int; begin
  if not is_staff() then return 0; end if;
  insert into reminders (user_id, ref, title, body, remind_at)
  select id, 'wsum:' || pid || ':' || to_char(now(),'YYYYMMDDHH24MI'), 'סיכום שבועי · ' || coalesce((select name from projects where id = pid),''), left(coalesce(body,''),1500), now()
  from profiles where partner and role in ('team','ceo') and id <> auth.uid();
  get diagnostics n = row_count; return n;
end $$;
revoke execute on function send_weekly_summary(uuid, text) from public, anon;
grant execute on function send_weekly_summary(uuid, text) to authenticated;
