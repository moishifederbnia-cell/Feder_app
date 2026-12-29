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
