-- ===================== part41_notify_leads.sql (21.12.26) =====================
-- בקשה 18 של אמתי: שם "אמתי", שדות למתעניינים, והתראות מלאות בין הצוות, הלקוח והאדריכלית.
-- לא מוחק נתונים. בטוח להרצה חוזרת.

-- ---------- 1. השם "אמתי" (פעם אחת) ----------
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'name_amitai_v1') then
    -- גיבוי השמות הישנים לפני השינוי (בתוך המסד, לא בגיטהאב)
    create schema if not exists backup_v63;
    revoke all on schema backup_v63 from public, anon, authenticated;
    create table if not exists backup_v63.names as
      select 'profiles'::text as tbl, id::text as id, name from profiles where name like '%אמיתי%'
      union all select 'team_members', id::text, name from team_members where name like '%אמיתי%';
    update profiles set name = replace(name, 'אמיתי', 'אמתי') where name like '%אמיתי%';
    update team_members set name = replace(name, 'אמיתי', 'אמתי') where name like '%אמיתי%';
    insert into sec_migrations(key) values ('name_amitai_v1');
  end if;
end $$;

-- ---------- 2. מתעניינים: אחראי נוסף, איש קשר, מייל, איש קשר נוסף ----------
alter table leads add column if not exists owner2 text;
alter table leads add column if not exists contact_name text;
alter table leads add column if not exists email text;
alter table leads add column if not exists contact2_name text;
alter table leads add column if not exists contact2_phone text;

-- ---------- 3. התראות ----------
-- למי שבפרויקט (לקוח / אדריכלית עם גישה פעילה), לא למי שעשה את הפעולה, ולא יותר מפעם ב-hold לאותו נושא
create or replace function notify_project(pid uuid, roles text[], t text, b text, r text, hold interval default interval '0') returns void
language sql security definer set search_path = public as
$$ insert into reminders (user_id, ref, title, body, remind_at)
   select c.user_id, r, t, b, now()
   from client_projects c join profiles p on p.id = c.user_id
   where c.project_id = pid and c.access = 'active' and (c.access_until is null or c.access_until >= (now() at time zone 'Asia/Jerusalem')::date)
     and p.role = any(roles) and c.user_id is distinct from auth.uid()
     and (hold = interval '0' or not exists (select 1 from reminders x where x.user_id = c.user_id and x.ref = r and x.created_at > now() - hold)) $$;
revoke execute on function notify_project(uuid, text[], text, text, text, interval) from public, anon, authenticated;

create or replace function actor_role() returns text
language sql security definer stable set search_path = public as
$$ select coalesce((select role from profiles where id = auth.uid()), 'system') $$;
revoke execute on function actor_role() from public, anon, authenticated;

create or replace function pname(pid uuid) returns text
language sql security definer stable set search_path = public as $$ select coalesce((select name from projects where id = pid), '') $$;
revoke execute on function pname(uuid) from public, anon, authenticated;

-- הודעות: מהלקוח/האדריכלית לצוות, ומהצוות למי שההודעה מיועדת לו
create or replace function notify_client_msg() returns trigger
language plpgsql security definer set search_path = public as
$$ declare ar text := actor_role(); begin
  if ar in ('client','architect') then
    perform notify_staff(case when tg_table_name = 'change_requests' then 'בקשת שינוי מהלקוח'
                              when ar = 'architect' then 'הודעה מהאדריכלית' else 'הודעה מהלקוח' end,
      left(coalesce(new.body,''), 120) || ' · ' || pname(new.project_id), 'cmsg:' || new.id);
  elsif tg_table_name = 'messages' then
    if to_jsonb(new)->>'audience' in ('shared','client','architect') then
      perform notify_project(new.project_id, case to_jsonb(new)->>'audience' when 'shared' then array['client','architect'] else array[to_jsonb(new)->>'audience'] end,
        'הודעה מפדר בניה', left(coalesce(new.body,''), 120) || ' · ' || pname(new.project_id), 'msg:' || new.id);
    end if;
  end if;
  return new;
end $$;

-- קבצים ותוכניות שפורסמו
create or replace function notify_plan_pub() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.client_visible and (tg_op = 'INSERT' or not coalesce(old.client_visible,false)) then
    perform notify_project(new.project_id, array['client'], 'קובץ חדש בפרויקט', coalesce(new.title,'') || ' · ' || pname(new.project_id), 'planpub:' || new.id);
  end if;
  if new.architect_visible and (tg_op = 'INSERT' or not coalesce(old.architect_visible,false)) then
    perform notify_project(new.project_id, array['architect'], 'תוכנית חדשה בפרויקט', coalesce(new.title,'') || ' · ' || pname(new.project_id), 'planpub:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists plan_pub_notify on plans;
create trigger plan_pub_notify after insert or update of client_visible, architect_visible on plans for each row execute function notify_plan_pub();

-- תמונות ותיעוד שפורסמו: התראה אחת לכמה שעות, לא על כל תמונה
create or replace function notify_doc_pub() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.client_visible and new.infra_item_id is null and (tg_op = 'INSERT' or not coalesce(old.client_visible,false)) then
    perform notify_project(new.project_id, array['client','architect'], 'תמונות חדשות מהאתר', pname(new.project_id), 'docpub:' || new.project_id, interval '4 hours');
  end if;
  return new;
end $$;
drop trigger if exists doc_pub_notify on docs;
create trigger doc_pub_notify after insert or update of client_visible on docs for each row execute function notify_doc_pub();

create or replace function notify_infra_pub() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.published and (tg_op = 'INSERT' or not old.published) then
    perform notify_project(new.project_id, array['client'], 'תיק התשתיות עודכן', pname(new.project_id), 'infrapub:' || new.project_id, interval '4 hours');
  end if;
  return new;
end $$;
drop trigger if exists infra_pub_notify on infra_items;
create trigger infra_pub_notify after insert or update of published on infra_items for each row execute function notify_infra_pub();

-- שלבים: פורסם שלב, או שלב גלוי הושלם
create or replace function notify_stage() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.client_visible and new.section <> 'client' then
    if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
      perform notify_project(new.project_id, array['client','architect'], 'שלב הושלם', coalesce(new.title,'') || ' · ' || pname(new.project_id), 'stagedone:' || new.id);
    elsif tg_op = 'UPDATE' and not coalesce(old.client_visible,false) then
      perform notify_project(new.project_id, array['client','architect'], 'עדכון בלוח הזמנים', pname(new.project_id), 'stagepub:' || new.project_id, interval '4 hours');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists stage_notify on sched_rows;
create trigger stage_notify after insert or update of status, client_visible on sched_rows for each row execute function notify_stage();

-- תשלומים: בקשת תשלום ללקוח
create or replace function notify_payment() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.client_visible and new.status = 'sent_to_client' and (tg_op = 'INSERT' or old.status is distinct from 'sent_to_client' or not coalesce(old.client_visible,false)) then
    perform notify_project(new.project_id, array['client'], 'בקשת תשלום', coalesce(new.title,'') || ' · ' || pname(new.project_id), 'pay:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists payment_notify on payments;
create trigger payment_notify after insert or update of status, client_visible on payments for each row execute function notify_payment();

-- שינויים: הצעת מחיר ללקוח, ותשובת הלקוח לצוות
create or replace function notify_change() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.status = 'הצעת מחיר' and new.price is not null and old.status is distinct from 'הצעת מחיר' then
    perform notify_project(new.project_id, array['client'], 'הצעת מחיר לשינוי', left(coalesce(new.body,''), 100) || ' · ' || pname(new.project_id), 'chg:' || new.id);
  end if;
  if new.client_ok is not null and old.client_ok is null then
    -- מי שיש לו כספים מלאים כבר מקבל את האישור עם המחיר; כאן כל השאר, ודחייה לכולם
    insert into reminders (user_id, ref, title, body, remind_at)
    select id, 'chgok:' || new.id, case when new.client_ok then 'הלקוח אישר שינוי' else 'הלקוח דחה שינוי' end,
           left(coalesce(new.body,''), 100) || ' · ' || pname(new.project_id), now()
    from profiles where role in ('admin','team','ceo') and (not new.client_ok or not coalesce(finance_access,false));
  end if;
  return new;
end $$;
drop trigger if exists change_notify on change_requests;
create trigger change_notify after update of status, client_ok on change_requests for each row execute function notify_change();

-- משימות: מי שנוסף כאחראי מקבל התראה, ופגישה שפורסמה ללקוח מתריעה לו
create or replace function notify_task() returns trigger
language plpgsql security definer set search_path = public as
$$ declare newids jsonb; oldids jsonb; begin
  newids := coalesce(new.assignee_ids, '[]'::jsonb) || case when new.assignee_id is null then '[]'::jsonb else jsonb_build_array(new.assignee_id::text) end;
  oldids := case when tg_op = 'UPDATE' then coalesce(old.assignee_ids, '[]'::jsonb) || case when old.assignee_id is null then '[]'::jsonb else jsonb_build_array(old.assignee_id::text) end else '[]'::jsonb end;
  if new.status is distinct from 'הושלם' then
    insert into reminders (user_id, ref, title, body, remind_at)
    select distinct m.user_id, 'asg:' || new.id || ':' || m.id, case when new.kind = 'פגישה' then 'פגישה חדשה בשבילך' else 'משימה חדשה בשבילך' end,
           coalesce(new.title,'') || coalesce(' · ' || nullif(pname(new.project_id),''), ''), now()
    from team_members m
    where m.user_id is not null and m.user_id is distinct from auth.uid()
      and newids ? m.id::text and not (oldids ? m.id::text);
  end if;
  if new.kind = 'פגישה' and new.client_visible and new.project_id is not null and (tg_op = 'INSERT' or not coalesce(old.client_visible,false)) then
    perform notify_project(new.project_id, array['client'], 'פגישה חדשה', coalesce(new.title,'') || coalesce(' · ' || to_char(new.due, 'DD.MM'), '') || coalesce(' ' || new.due_time, ''), 'meet:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists task_notify on tasks;
create trigger task_notify after insert or update of assignee_id, assignee_ids, client_visible on tasks for each row execute function notify_task();

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    and p.proname in ('notify_client_msg','notify_plan_pub','notify_doc_pub','notify_infra_pub','notify_stage','notify_payment','notify_change','notify_task') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
