-- v65: בקשות אמתי #20-#24 (23.12.2026)
-- 0. גיבוי בתוך המסד לפני שינוי (פעם אחת)
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'v65_backup') then
    create schema if not exists backup_v64;
    revoke all on schema backup_v64 from public, anon, authenticated;
    create table if not exists backup_v64.profiles as select * from profiles;
    create table if not exists backup_v64.team_members as select * from team_members;
    create table if not exists backup_v64.docs as select * from docs;
    create table if not exists backup_v64.tasks as select * from tasks;
    create table if not exists backup_v64.projects as select * from projects;
    create table if not exists backup_v64.leads as select * from leads;
    insert into sec_migrations(key) values ('v65_backup');
  end if;
end $$;

-- ---------- 1. שותפים (אבי ואמתי): ניהול משתמשים + אזור נושאים ----------
alter table profiles add column if not exists partner boolean not null default false;
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'v65_partner_seed') then
    -- מי שיש לו היום כספים מלאים ואינו המנהל הראשי = אבי ואמתי
    update profiles set partner = true where finance_access and role in ('team','ceo');
    insert into sec_migrations(key) values ('v65_partner_seed');
  end if;
end $$;

create or replace function is_partner() returns boolean
language sql security definer stable set search_path = public as
$$ select exists(select 1 from profiles where id = auth.uid() and partner and role in ('team','ceo')) $$;

create or replace function can_manage_users() returns boolean
language sql security definer stable set search_path = public as
$$ select exists(select 1 from profiles where id = auth.uid() and (role = 'admin' or (partner and role in ('team','ceo')))) $$;

-- שמירה על המנהל הראשי: אף אחד מהאפליקציה לא יכול לגעת בשורה של מנהל ראשי (חוץ ממנו עצמו),
-- לא יכול להפוך מישהו למנהל ראשי (חוץ ממנהל ראשי), ולא יכול לשנות את סימון "שותף".
create or replace function guard_owner_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare me text;
begin
  if auth.uid() is null then return coalesce(NEW, OLD); end if;   -- שרת / עורך SQL של הבעלים
  select role into me from profiles where id = auth.uid();
  if TG_OP = 'DELETE' then
    if OLD.role = 'admin' then raise exception 'אי אפשר למחוק את המנהל הראשי'; end if;
    return OLD;
  end if;
  if OLD.role = 'admin' and OLD.id <> auth.uid() then raise exception 'אי אפשר לשנות את המנהל הראשי'; end if;
  if NEW.role = 'admin' and OLD.role <> 'admin' and coalesce(me,'') <> 'admin' then raise exception 'רק המנהל הראשי יכול למנות מנהל ראשי'; end if;
  if NEW.partner is distinct from OLD.partner then raise exception 'אי אפשר לשנות שותף מהאפליקציה'; end if;
  if NEW.id = auth.uid() and NEW.role is distinct from OLD.role and coalesce(me,'') <> 'admin' then raise exception 'אי אפשר לשנות את התפקיד של עצמך'; end if;
  return NEW;
end $$;
drop trigger if exists trg_guard_owner on profiles;
create trigger trg_guard_owner before update or delete on profiles for each row execute function guard_owner_row();

drop policy if exists "admin edits profiles" on profiles;
drop policy if exists "managers edit profiles" on profiles;
create policy "managers edit profiles" on profiles for update using (can_manage_users()) with check (can_manage_users());

drop policy if exists "admin edits team" on team_members;
create policy "admin edits team" on team_members for all using (can_manage_users()) with check (can_manage_users());

create or replace function admin_delete_user(uid uuid)
returns void
language plpgsql security definer set search_path = public, auth as
$$
begin
  if not can_manage_users() then raise exception 'not allowed'; end if;
  if uid = auth.uid() then raise exception 'cannot delete yourself'; end if;
  if exists (select 1 from profiles where id = uid and role = 'admin') then raise exception 'אי אפשר למחוק את המנהל הראשי'; end if;
  update team_members set user_id = null where user_id = uid;
  delete from client_projects where user_id = uid;
  delete from worker_access where user_id = uid;
  delete from push_subscriptions where user_id = uid;
  update messages set sender = null where sender = uid;
  delete from profiles where id = uid;
  delete from auth.users where id = uid;
end
$$;

-- נושאים פרטיים לאבי ולאמתי
create table if not exists topics (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  owner text not null default 'שנינו' check (owner in ('אבי','אמתי','שנינו')),
  status text not null default 'לא דובר' check (status in ('לא דובר','דובר','בוצע')),
  decision text,
  created_by uuid default auth.uid(),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table topics enable row level security;
drop policy if exists "partners all" on topics;
create policy "partners all" on topics for all using (is_partner()) with check (is_partner());

-- ---------- 2. תיעוד ותיק תשתיות, תחומים ותת-תחומים ----------
alter table docs add column if not exists infra boolean not null default false;
alter table docs add column if not exists infra_note text;
alter table docs add column if not exists substage text;
update docs set infra = true where infra_item_id is not null and not infra;

create table if not exists doc_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent text,                 -- null = תחום; אחרת = תת-תחום של התחום הזה
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (name, parent)
);
create unique index if not exists doc_stages_top on doc_stages(name) where parent is null;
alter table doc_stages enable row level security;
drop policy if exists "staff all" on doc_stages;
create policy "staff all" on doc_stages for all using (is_staff()) with check (is_staff());
insert into doc_stages(name, sort)
select v, i from unnest(array['חשמל','אינסטלציה','איטום','ריצוף','בנייה','הריסה','משימה','אחר']) with ordinality as t(v, i)
where not exists (select 1 from doc_stages);

-- ---------- 3. מנהל עבודה: כל הפרויקט שמשויך אליו, בלי כספים ובלי הודעות פרטיות ----------
drop function if exists worker_tasks();
create or replace function worker_tasks()
returns table(id uuid, title text, title_ar text, notes text, notes_ar text, status text,
              due date, due_time text, kind text, photo text, project_id uuid,
              project_name text, project_name_ar text, assignee_id uuid, assignee_name text,
              mine boolean, stage_id uuid, stage_title text, stage_title_ar text,
              evidence_required text)
language sql security definer stable set search_path = public as
$$ select t.id, t.title, t.title_ar, t.notes, t.notes_ar, t.status, t.due, t.due_time,
          t.kind, t.photo, t.project_id, p.name, p.name_ar, m.id,
          coalesce(m.name_ar, m.name),
          exists (select 1 from team_members me where me.user_id = auth.uid() and (me.id = t.assignee_id or coalesce(t.assignee_ids,'[]'::jsonb) ? me.id::text)),
          t.stage_id, r.title, r.title_ar, t.evidence_required
   from tasks t
   left join team_members m on m.id = t.assignee_id
   left join projects p on p.id = t.project_id
   left join sched_rows r on r.id = t.stage_id
   where worker_project(t.project_id)
   order by t.due nulls last, t.created_at $$;

create or replace function worker_set_done(tid uuid, is_done boolean)
returns void
language plpgsql security definer set search_path = public as
$$ begin
  if not is_worker() then return; end if;
  update tasks set status = case when is_done then 'הושלם' else 'לביצוע' end,
                   done_at = case when is_done then now() else null end,
                   completed_at = case when is_done then now() else null end,
                   completed_by = case when is_done then auth.uid() else null end
  where id = tid and worker_project(project_id);
end $$;

create or replace function worker_add_task(pid uuid, task_title text, task_due date default null, for_me boolean default true)
returns uuid
language plpgsql security definer set search_path = public as
$$ declare tid uuid; mid uuid; begin
  if not worker_project(pid) or coalesce(trim(task_title),'') = '' then return null; end if;
  select id into mid from team_members where user_id = auth.uid() limit 1;
  insert into tasks (project_id, title, title_ar, status, due, assignee_id, assignee_ids)
  values (pid, left(trim(task_title), 200), left(trim(task_title), 200), 'לביצוע', task_due,
          case when for_me then mid end,
          case when for_me and mid is not null then jsonb_build_array(mid::text) else '[]'::jsonb end)
  returning id into tid;
  insert into reminders (user_id, ref, title, body, remind_at)
  select id, 'wtask:' || tid, 'משימה חדשה ממנהל העבודה', left(trim(task_title),120) || ' · ' || coalesce((select name from projects where id = pid),''), now()
  from profiles where role in ('admin','team','ceo');
  return tid;
end $$;

create or replace function worker_docs()
returns table(id uuid, project_id uuid, title text, stage text, substage text, note text, photo text, link text, date date)
language sql security definer stable set search_path = public as
$$ select d.id, d.project_id, d.title, d.stage, d.substage, d.note, d.photo, d.link, d.date
   from docs d where worker_project(d.project_id)
   order by d.date desc nulls last, d.created_at desc limit 300 $$;

-- הודעות שמשותפות לכולם בפרויקט (לא פרטיות של לקוח/אדריכלית ולא פנימיות)
drop function if exists worker_messages();
create or replace function worker_messages()
returns table(id uuid, project_id uuid, body text, sender_role text, created_at timestamptz)
language sql security definer stable set search_path = public as
$$ select m.id, m.project_id, m.body, m.sender_role, m.created_at
   from messages m where worker_project(m.project_id) and coalesce(m.audience,'') = 'shared'
   order by m.created_at desc limit 100 $$;

create or replace function is_task_photo(n text)
returns boolean
language sql security definer stable set search_path = public as
$$ select is_worker() and (
     exists (select 1 from tasks t where t.photo = n and worker_project(t.project_id))
     or exists (select 1 from docs d where d.photo = n and worker_project(d.project_id))
   ) $$;

-- ---------- 4. התראות על עיכובים: לכל מי שמשויך לפרויקט + הצוות ----------
create or replace function notify_delay(pid uuid, refkey text, t_he text, b_he text, t_ar text, b_ar text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from reminders where ref = refkey) then return; end if;
  insert into reminders (user_id, ref, title, body, remind_at)
  select id, refkey, t_he, b_he, now() from profiles
   where role in ('admin','team','ceo') and id is distinct from auth.uid();
  insert into reminders (user_id, ref, title, body, remind_at)
  select a.user_id, refkey, t_ar, b_ar, now() from worker_access a join profiles pr on pr.id = a.user_id
   where a.project_id = pid and pr.role = 'worker' and a.user_id is distinct from auth.uid();
end $$;

create or replace function delay_stage_trg() returns trigger
language plpgsql security definer set search_path = public as $$
declare pn text; pa text;
begin
  if NEW.section = 'client' then return NEW; end if;
  select name, coalesce(name_ar, name) into pn, pa from projects where id = NEW.project_id;
  if NEW.forecast_end is not null and NEW.forecast_end > coalesce(OLD.forecast_end, NEW.planned_end, NEW.forecast_end) then
    perform notify_delay(NEW.project_id, 'delay:stage:' || NEW.id || ':' || NEW.forecast_end,
      'עיכוב בגאנט', NEW.title || ' נדחה ל-' || to_char(NEW.forecast_end,'DD/MM') || ' · ' || pn,
      'تأخير في الجدول', coalesce(NEW.title_ar, NEW.title) || ' تأجّل إلى ' || to_char(NEW.forecast_end,'DD/MM') || ' · ' || pa);
  end if;
  if NEW.status in ('blocked','waiting') and OLD.status is distinct from NEW.status then
    perform notify_delay(NEW.project_id, 'delay:stagest:' || NEW.id || ':' || NEW.status || ':' || current_date,
      case NEW.status when 'blocked' then 'שלב תקוע' else 'שלב ממתין' end, NEW.title || ' · ' || pn,
      case NEW.status when 'blocked' then 'مرحلة متوقفة' else 'مرحلة بانتظار' end, coalesce(NEW.title_ar, NEW.title) || ' · ' || pa);
  end if;
  return NEW;
end $$;
drop trigger if exists trg_delay_stage on sched_rows;
create trigger trg_delay_stage after update on sched_rows for each row execute function delay_stage_trg();

create or replace function delay_task_trg() returns trigger
language plpgsql security definer set search_path = public as $$
declare pn text; pa text;
begin
  if NEW.project_id is null or NEW.status = 'הושלם' then return NEW; end if;
  if OLD.due is not null and NEW.due is not null and NEW.due > OLD.due then
    select name, coalesce(name_ar, name) into pn, pa from projects where id = NEW.project_id;
    perform notify_delay(NEW.project_id, 'delay:task:' || NEW.id || ':' || NEW.due,
      'משימה נדחתה', NEW.title || ' → ' || to_char(NEW.due,'DD/MM') || ' · ' || pn,
      'مهمة تأجّلت', coalesce(NEW.title_ar, NEW.title) || ' → ' || to_char(NEW.due,'DD/MM') || ' · ' || pa);
  end if;
  return NEW;
end $$;
drop trigger if exists trg_delay_task on tasks;
create trigger trg_delay_task after update of due on tasks for each row execute function delay_task_trg();

-- פעם ביום (10:00): משימות שעבר להן התאריך ושלבים שעברו את הסיום המתוכנן
create or replace function remind_delays() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select t.id, t.title, coalesce(t.title_ar,t.title) ta, t.due, t.project_id, p.name pn, coalesce(p.name_ar,p.name) pa
           from tasks t join projects p on p.id = t.project_id
           where t.status <> 'הושלם' and t.due is not null and t.due < current_date and t.due >= current_date - 30 loop
    perform notify_delay(r.project_id, 'late:task:' || r.id || ':' || r.due,
      'משימה באיחור', r.title || ' · היה עד ' || to_char(r.due,'DD/MM') || ' · ' || r.pn,
      'مهمة متأخرة', r.ta || ' · ' || to_char(r.due,'DD/MM') || ' · ' || r.pa);
  end loop;
  for r in select s.id, s.title, coalesce(s.title_ar,s.title) ta, coalesce(s.forecast_end,s.planned_end) e, s.project_id, p.name pn, coalesce(p.name_ar,p.name) pa
           from sched_rows s join projects p on p.id = s.project_id
           where s.section <> 'client' and s.status not in ('done','cancelled') and coalesce(s.forecast_end,s.planned_end) < current_date
             and coalesce(s.forecast_end,s.planned_end) >= current_date - 30 loop
    perform notify_delay(r.project_id, 'late:stage:' || r.id || ':' || r.e,
      'שלב בגאנט באיחור', r.title || ' · היה אמור להסתיים ' || to_char(r.e,'DD/MM') || ' · ' || r.pn,
      'مرحلة متأخرة', r.ta || ' · ' || to_char(r.e,'DD/MM') || ' · ' || r.pa);
  end loop;
end $$;

create or replace function feder_hourly_jobs() returns void
language plpgsql security definer set search_path = public as
$$ declare t timestamp := now() at time zone 'Asia/Jerusalem'; begin
  if extract(hour from t) = 10 and extract(dow from t) not in (5,6) then perform remind_open_items(); perform remind_delays(); end if;
  if extract(hour from t) = 15 and extract(dow from t) = 4 then perform create_weekly_update_reminders(); end if;
end $$;

-- הרשאות הפעלה
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'is_partner','can_manage_users','admin_delete_user','worker_tasks','worker_set_done','worker_add_task','worker_docs','worker_messages','is_task_photo') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'guard_owner_row','notify_delay','delay_stage_trg','delay_task_trg','remind_delays','feder_hourly_jobs') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
