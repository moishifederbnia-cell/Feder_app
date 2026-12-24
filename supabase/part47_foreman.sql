-- v76: מנהל עבודה (בקשה #41). שפה לפי אדם, גישה מלאה לפרויקטים ששויכו אליו, בלי כספים, הרשאות, נושאים ומתעניינים.
alter table profiles add column if not exists lang text not null default 'he';
do $$ begin
  alter table profiles add constraint profiles_lang_check check (lang in ('he','ar'));
exception when duplicate_object then null; end $$;
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'v76_worker_lang') then
    -- מי שהיה מנהל עבודה עד היום עבד בערבית (אבו יאסר); מעכשיו ברירת המחדל עברית
    update profiles set lang = 'ar' where role = 'worker';
    insert into sec_migrations(key) values ('v76_worker_lang');
  end if;
end $$;

create or replace function my_lang() returns text
language sql security definer stable set search_path = public as
$$ select coalesce((select lang from profiles where id = auth.uid()), 'he') $$;

-- שינוי שפה: מי שמנהל משתמשים (ולא בשורה של המנהל הראשי – זה כבר נאכף ב-guard_owner_row)
-- profiles update policy "managers edit profiles" כבר קיים.

-- תוכניות ומסמכים בפרויקטים שלו
create or replace function worker_plans()
returns table(id uuid, project_id uuid, title text, kind text, file_path text, file_name text, file_type text, notes text, created_at timestamptz)
language sql security definer stable set search_path = public as
$$ select p.id, p.project_id, p.title, p.kind, p.file_path, p.file_name, p.file_type, p.notes, p.created_at
   from plans p where worker_project(p.project_id) order by p.created_at desc limit 200 $$;

-- שינויים בלי סכומים
create or replace function worker_changes()
returns table(id uuid, project_id uuid, body text, status text, reply text, client_ok boolean, created_at timestamptz)
language sql security definer stable set search_path = public as
$$ select c.id, c.project_id, c.body, c.status, c.reply, c.client_ok, c.created_at
   from change_requests c where worker_project(c.project_id) order by c.created_at desc limit 200 $$;

-- כל ההודעות בפרויקט, כולל של הלקוח ושל האדריכלית
drop function if exists worker_messages();
create or replace function worker_messages()
returns table(id uuid, project_id uuid, body text, sender_role text, sender_name text, audience text, created_at timestamptz)
language sql security definer stable set search_path = public as
$$ select m.id, m.project_id, m.body, coalesce(m.sender_role, pr.role), pr.name, m.audience, m.created_at
   from messages m left join profiles pr on pr.id = m.sender
   where worker_project(m.project_id)
   order by m.created_at desc limit 200 $$;

-- קבצים שמותר לו לפתוח: תמונות משימות, תיעוד, קבלת סחורה, ותוכניות בפרויקטים שלו
create or replace function is_task_photo(n text)
returns boolean
language sql security definer stable set search_path = public as
$$ select is_worker() and (
     exists (select 1 from tasks t where (t.photo = n or t.photos ? n) and worker_project(t.project_id))
     or exists (select 1 from docs d where d.photo = n and worker_project(d.project_id))
     or exists (select 1 from plans p where p.file_path = n and worker_project(p.project_id))
   ) $$;

-- התראות לפי השפה של כל אדם
create or replace function notify_delay(pid uuid, refkey text, t_he text, b_he text, t_ar text, b_ar text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from reminders where ref = refkey) then return; end if;
  insert into reminders (user_id, ref, title, body, remind_at)
  select id, refkey, case when lang = 'ar' then t_ar else t_he end, case when lang = 'ar' then b_ar else b_he end, now() from profiles
   where role in ('admin','team','ceo') and id is distinct from auth.uid();
  insert into reminders (user_id, ref, title, body, remind_at)
  select a.user_id, refkey, case when pr.lang = 'ar' then t_ar else t_he end, case when pr.lang = 'ar' then b_ar else b_he end, now()
   from worker_access a join profiles pr on pr.id = a.user_id
   where a.project_id = pid and pr.role = 'worker' and a.user_id is distinct from auth.uid();
end $$;

create or replace function notify_task() returns trigger
language plpgsql security definer set search_path = public as
$$ declare newids jsonb; oldids jsonb; begin
  newids := coalesce(new.assignee_ids, '[]'::jsonb) || case when new.assignee_id is null then '[]'::jsonb else jsonb_build_array(new.assignee_id::text) end;
  oldids := case when tg_op = 'UPDATE' then coalesce(old.assignee_ids, '[]'::jsonb) || case when old.assignee_id is null then '[]'::jsonb else jsonb_build_array(old.assignee_id::text) end else '[]'::jsonb end;
  if new.status is distinct from 'הושלם' then
    insert into reminders (user_id, ref, title, body, remind_at)
    select distinct m.user_id, 'asg:' || new.id || ':' || m.id,
           case when coalesce(pr.lang,'he') = 'ar' then (case when new.kind = 'פגישה' then 'اجتماع جديد لك' else 'مهمة جديدة لك' end)
                else (case when new.kind = 'פגישה' then 'פגישה חדשה בשבילך' else 'משימה חדשה בשבילך' end) end,
           case when coalesce(pr.lang,'he') = 'ar' then coalesce(new.title_ar, new.title, '') || coalesce(' · ' || nullif((select coalesce(name_ar, name) from projects where id = new.project_id),''), '')
                else coalesce(new.title,'') || coalesce(' · ' || nullif(pname(new.project_id),''), '') end, now()
    from team_members m left join profiles pr on pr.id = m.user_id
    where m.user_id is not null and m.user_id is distinct from auth.uid()
      and newids ? m.id::text and not (oldids ? m.id::text);
  end if;
  if new.kind = 'פגישה' and new.client_visible and new.project_id is not null and (tg_op = 'INSERT' or not coalesce(old.client_visible,false)) then
    perform notify_project(new.project_id, array['client'], 'פגישה חדשה', coalesce(new.title,'') || coalesce(' · ' || to_char(new.due, 'DD.MM'), '') || coalesce(' ' || new.due_time, ''), 'meet:' || new.id);
  end if;
  return new;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'my_lang','worker_plans','worker_changes','worker_messages','is_task_photo') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('notify_delay','notify_task') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
