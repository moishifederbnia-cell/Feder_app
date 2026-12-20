-- ===================== part37_living_gantt.sql =====================
-- גאנט חי ומנהל עבודה. מבוסס על part33 של אמיתי ושירה, מותאם לשלוש רמות הכספים ולמשימות עם כמה אחראים.
-- להריץ אחרי part36. בטוח להרצה חוזרת.

create or replace function is_worker() returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'worker') $$;
grant execute on function is_worker() to authenticated;

create or replace function worker_project(pid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select is_worker() and exists (
  select 1 from worker_access a where a.user_id = auth.uid() and a.project_id = pid
) $$;
grant execute on function worker_project(uuid) to authenticated;

-- ---------- פרויקט ושלב ----------
alter table projects add column if not exists contract_target_date date;
alter table projects add column if not exists gantt_migrated_at timestamptz;

alter table sched_rows add column if not exists title_ar text;
alter table sched_rows add column if not exists weight numeric not null default 1 check (weight > 0);
alter table sched_rows add column if not exists planned_start date;
alter table sched_rows add column if not exists planned_end date;
alter table sched_rows add column if not exists forecast_start date;
alter table sched_rows add column if not exists forecast_end date;
alter table sched_rows add column if not exists actual_start date;
alter table sched_rows add column if not exists actual_end date;
alter table sched_rows add column if not exists status text not null default 'not_started'
  check (status in ('not_started','in_progress','waiting','blocked','done','cancelled'));
alter table sched_rows add column if not exists progress_mode text not null default 'calculated'
  check (progress_mode in ('calculated','manual'));
alter table sched_rows add column if not exists manual_pct int check (manual_pct between 0 and 100);
alter table sched_rows add column if not exists manual_reason text;
alter table sched_rows add column if not exists manual_by uuid references profiles(id);
alter table sched_rows add column if not exists manual_at timestamptz;
alter table sched_rows add column if not exists client_visible boolean not null default false;
alter table sched_rows add column if not exists payment_trigger boolean not null default false;
alter table sched_rows add column if not exists requires_infrastructure_doc boolean not null default false;
alter table sched_rows add column if not exists infrastructure_doc_id uuid;
alter table sched_rows add column if not exists infrastructure_exception_reason text;
alter table sched_rows add column if not exists infrastructure_exception_by uuid references profiles(id);
alter table sched_rows add column if not exists infrastructure_exception_at timestamptz;
alter table sched_rows add column if not exists work_type text;
alter table sched_rows add column if not exists legacy_gantt_id uuid unique;

-- ---------- משימה מקושרת ותיעוד ----------
alter table tasks add column if not exists stage_id uuid references sched_rows(id) on delete set null;
alter table tasks add column if not exists weight numeric not null default 1 check (weight > 0);
alter table tasks add column if not exists required_for_stage boolean not null default false;
alter table tasks add column if not exists evidence_required text
  check (evidence_required is null or evidence_required in ('photo','infrastructure','approval','signature'));
alter table tasks add column if not exists blocked_reason text
  check (blocked_reason is null or blocked_reason in ('material','client','architect','subcontractor','crew','weather','other'));
alter table tasks add column if not exists completed_at timestamptz;
alter table tasks add column if not exists completed_by uuid references profiles(id);
alter table tasks add column if not exists approved_at timestamptz;
alter table tasks add column if not exists approved_by uuid references profiles(id);

alter table docs add column if not exists stage_id uuid references sched_rows(id) on delete set null;
alter table docs add column if not exists infra_system text;
alter table docs add column if not exists room text;
alter table docs add column if not exists uploaded_by uuid references profiles(id);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sched_rows_infrastructure_doc_fk') then
    alter table sched_rows add constraint sched_rows_infrastructure_doc_fk
      foreign key (infrastructure_doc_id) references docs(id) on delete set null;
  end if;
end $$;

-- שער תיעוד תשתית גם בשרת, לא רק בממשק.
create or replace function enforce_infrastructure_gate() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.requires_infrastructure_doc
     and (new.status = 'done' or coalesce(new.actual,0) >= 100 or coalesce(new.manual_pct,0) >= 100)
     and new.infrastructure_doc_id is null
     and not exists (
       select 1 from docs d
       where d.stage_id = new.id and d.project_id = new.project_id
         and (d.infra_system is not null or d.stage in ('חשמל','אינסטלציה','איטום','ריצוף','בנייה'))
     )
     and coalesce(trim(new.infrastructure_exception_reason),'') = '' then
    raise exception 'אי אפשר לסגור שלב בלי תיעוד תשתית, אלא בחריגה מאושרת עם סיבה';
  end if;
  if coalesce(trim(new.infrastructure_exception_reason),'') <> ''
     and (new.infrastructure_exception_by is null or new.infrastructure_exception_at is null) then
    raise exception 'חריגת תיעוד תשתית דורשת מאשר וחותמת זמן';
  end if;
  if new.progress_mode = 'manual' and coalesce(trim(new.manual_reason),'') = '' then
    raise exception 'עקיפה ידנית דורשת סיבה';
  end if;
  return new;
end $$;
drop trigger if exists sched_rows_infrastructure_gate on sched_rows;
create trigger sched_rows_infrastructure_gate
  before insert or update on sched_rows
  for each row execute function enforce_infrastructure_gate();

-- ---------- תלויות, עדכון שבועי, היסטוריה ----------
create table if not exists stage_dependencies (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  stage_id uuid not null references sched_rows(id) on delete cascade,
  depends_on_stage_id uuid not null references sched_rows(id) on delete cascade,
  kind text not null default 'finish_to_start'
    check (kind in ('finish_to_start','start_after_pct','start_together')),
  after_pct int check (after_pct between 0 and 100),
  lag_days int not null default 0 check (lag_days >= 0),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (stage_id <> depends_on_stage_id),
  unique (stage_id, depends_on_stage_id, kind)
);

create table if not exists weekly_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  week_start date not null,
  updated_by uuid references profiles(id),
  completed jsonb not null default '[]'::jsonb,
  blocked jsonb not null default '[]'::jsonb,
  next_week jsonb not null default '[]'::jsonb,
  completed_text text,
  blocked_text text,
  next_week_text text,
  worker_input text,
  worker_input_by uuid references profiles(id),
  worker_input_at timestamptz,
  photo_paths jsonb not null default '[]'::jsonb,
  snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','approved','needs_fix')),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, week_start)
);

create table if not exists stage_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  stage_id uuid references sched_rows(id) on delete set null,
  work_type text,
  planned_days numeric,
  actual_days numeric,
  delay_reasons jsonb not null default '[]'::jsonb,
  approval_wait_days numeric,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_tasks_stage on tasks(stage_id);
create index if not exists idx_docs_stage on docs(stage_id);
create index if not exists idx_stage_deps_stage on stage_dependencies(stage_id);
create index if not exists idx_stage_deps_depends on stage_dependencies(depends_on_stage_id);
create index if not exists idx_weekly_updates_project_week on weekly_updates(project_id, week_start desc);
create index if not exists idx_stage_history_work_type on stage_history(work_type, completed_at desc);

alter table stage_dependencies enable row level security;
alter table weekly_updates enable row level security;
alter table stage_history enable row level security;

drop policy if exists "staff all" on stage_dependencies;
create policy "staff all" on stage_dependencies for all using (is_staff()) with check (is_staff());
drop policy if exists "staff all" on weekly_updates;
create policy "staff all" on weekly_updates for all using (is_staff()) with check (is_staff());
drop policy if exists "staff all" on stage_history;
create policy "staff all" on stage_history for all using (is_staff()) with check (is_staff());
-- אבו יאסר לא ניגש ישירות לטבלאות האלה. רק RPC מצומצם למטה.

do $$ declare t text; begin
  foreach t in array array['stage_dependencies','weekly_updates'] loop
    begin execute format('alter publication supabase_realtime add table %I', t); exception when others then null; end;
  end loop;
end $$;

-- ---------- חישוב שלב אחד בשרת ----------
create or replace function stage_progress(sid uuid)
returns table(stage_id uuid, pct int, confidence text, task_count int, waiting_evidence int)
language sql security definer stable set search_path = public as
$$ with r as (select * from sched_rows where id = sid),
t as (
  select count(*)::int as n,
         coalesce(sum(weight),0) as w,
         coalesce(sum(weight * case
           when status = 'הושלם' and evidence_required is not null and approved_at is null then 0.8
           when status = 'הושלם' then 1
           when status = 'בתהליך' then 0.5
           else 0 end),0) as done_w,
         count(*) filter (where status = 'הושלם' and evidence_required is not null and approved_at is null)::int as waiting
  from tasks where stage_id = sid
)
select r.id,
  case when r.progress_mode = 'manual' and r.manual_pct is not null then r.manual_pct
       when t.n > 0 and t.w > 0 then case when r.status = 'done' then 100 else least(99, round(t.done_w / t.w * 100)::int) end
       else coalesce(r.actual,0) end,
  case when r.progress_mode = 'manual' or t.n = 0 then 'נמוך'
       when t.waiting > 0 then 'בינוני' else 'גבוה' end,
  t.n, t.waiting
from r cross join t
where is_staff() or worker_project(r.project_id)
   or (my_role() = 'client' and r.client_visible and my_client_project(r.project_id)) $$;
grant execute on function stage_progress(uuid) to authenticated;

-- האחוז השמור מתעדכן מהמשימות, אבל נעצר ב-99: שלב נסגר סופית רק כשאיש צוות סוגר אותו.
create or replace function sync_stage_actual() returns trigger
language plpgsql security definer set search_path = public as
$$ declare s uuid; begin
  foreach s in array array[case when tg_op <> 'DELETE' then new.stage_id end, case when tg_op <> 'INSERT' then old.stage_id end] loop
    if s is not null then
      update sched_rows r set actual = q.pct, status = case when q.pct > 0 then 'in_progress' else 'not_started' end, updated_at = now()
      from (select least(99, round(sum(t.weight * case
                when t.status = 'הושלם' and t.evidence_required is not null and t.approved_at is null then 0.8
                when t.status = 'הושלם' then 1 when t.status = 'בתהליך' then 0.5 else 0 end) / sum(t.weight) * 100)::int) as pct
            from tasks t where t.stage_id = s having count(*) > 0) q
      where r.id = s and r.progress_mode = 'calculated' and r.status not in ('done','cancelled') and r.actual is distinct from q.pct;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists tasks_sync_stage on tasks;
create trigger tasks_sync_stage after insert or delete or update of status, weight, stage_id, evidence_required, approved_at on tasks
  for each row execute function sync_stage_actual();

-- שורות גאנט קיימות שכבר ב-100%: מסומנות כסגורות (פעם אחת)
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'stage_status_v1') then
    update sched_rows set status = case when actual >= 100 then 'done' else 'in_progress' end where actual > 0 and status = 'not_started';
    insert into sec_migrations(key) values ('stage_status_v1');
  end if;
end $$;

-- ---------- אבו יאסר: רק שלו, בערבית, בלי סגירת שלב סופית ----------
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
          coalesce(m.name_ar, m.name), true, t.stage_id, r.title, r.title_ar, t.evidence_required
   from tasks t
   join team_members m on m.user_id = auth.uid() and (m.id = t.assignee_id or coalesce(t.assignee_ids,'[]'::jsonb) ? m.id::text)
   left join projects p on p.id = t.project_id
   left join sched_rows r on r.id = t.stage_id
   where is_worker()
     and t.status <> 'ממתין להחלטה'
     and worker_project(t.project_id) $$;
grant execute on function worker_tasks() to authenticated;

create or replace function worker_stages()
returns table(id uuid, project_id uuid, project_name text, project_name_ar text,
              title text, title_ar text, pct int, confidence text,
              requires_infrastructure_doc boolean, milestone boolean)
language sql security definer stable set search_path = public as
$$ select r.id, r.project_id, p.name, p.name_ar, r.title, r.title_ar,
          sp.pct, sp.confidence, r.requires_infrastructure_doc, coalesce(r.milestone,false)
   from sched_rows r
   join projects p on p.id = r.project_id
   cross join lateral stage_progress(r.id) sp
   where worker_project(r.project_id) and r.section <> 'client'
   order by r.sort, r.created_at $$;
grant execute on function worker_stages() to authenticated;

create or replace function worker_set_done(tid uuid, is_done boolean)
returns void
language plpgsql security definer set search_path = public as
$$ begin
  if not is_worker() then return; end if;
  -- מסמן משימה שלו כבוצעה. לא מאשר ראיה ולא סוגר שלב; מוישי מאשר סופית.
  update tasks set status = case when is_done then 'הושלם' else 'לביצוע' end,
                   done_at = case when is_done then now() else null end,
                   completed_at = case when is_done then now() else null end,
                   completed_by = case when is_done then auth.uid() else null end
  where id = tid
    and worker_project(project_id)
    and exists (select 1 from team_members m where m.user_id = auth.uid()
                and (m.id = tasks.assignee_id or coalesce(tasks.assignee_ids,'[]'::jsonb) ? m.id::text));
end $$;
grant execute on function worker_set_done(uuid, boolean) to authenticated;

create or replace function worker_add_doc(pid uuid, doc_title text, doc_stage text,
                                      doc_system text, doc_room text, doc_photo text,
                                      stage uuid default null)
returns uuid
language plpgsql security definer set search_path = public as
$$ declare did uuid; begin
  if not worker_project(pid) then return null; end if;
  if stage is not null and not exists (
    select 1 from sched_rows r where r.id = stage and r.project_id = pid
  ) then return null; end if;
  insert into docs (project_id, title, stage, infra_system, room, photo, date, stage_id, uploaded_by, client_visible)
  values (pid, coalesce(nullif(trim(doc_title),''),'תיעוד שטח'), coalesce(nullif(trim(doc_stage),''),'אחר'),
          nullif(trim(doc_system),''), nullif(trim(doc_room),''), doc_photo, current_date, stage, auth.uid(), false)
  returning id into did;
  return did;
end $$;
grant execute on function worker_add_doc(uuid,text,text,text,text,text,uuid) to authenticated;

create or replace function worker_weekly_input(pid uuid, txt text)
returns void
language plpgsql security definer set search_path = public as
$$ declare ws date := current_date - extract(dow from current_date)::int; begin
  if not worker_project(pid) or coalesce(trim(txt),'') = '' then return; end if;
  insert into weekly_updates (project_id, week_start, worker_input, worker_input_by, worker_input_at, status, updated_at)
  values (pid, ws, trim(txt), auth.uid(), now(), 'draft', now())
  on conflict (project_id, week_start) do update
    set worker_input = excluded.worker_input,
        worker_input_by = excluded.worker_input_by,
        worker_input_at = excluded.worker_input_at,
        updated_at = now();
  -- התראה למוישי/צוות, בלי כסף ובלי פרטי לקוח אחרים.
  insert into reminders (user_id, ref, title, body, remind_at)
  select id, 'weekly-worker:' || pid || ':' || extract(epoch from now())::bigint,
         'קלט לעדכון שבועי מאבו יאסר',
         (select name from projects where id = pid) || ': ' || left(trim(txt),180), now()
  from profiles where role in ('admin','team');
end $$;
grant execute on function worker_weekly_input(uuid,text) to authenticated;

-- תמונות משימה/תיעוד של אבו יאסר רק בפרויקט מורשה.
create or replace function is_task_photo(n text)
returns boolean
language sql security definer stable set search_path = public as
$$ select is_worker() and (
     exists (select 1 from tasks t join team_members m on m.user_id = auth.uid() and (m.id = t.assignee_id or coalesce(t.assignee_ids,'[]'::jsonb) ? m.id::text)
             where t.photo = n and worker_project(t.project_id))
     or exists (select 1 from docs d where d.photo = n and worker_project(d.project_id)
                and d.uploaded_by = auth.uid())
   ) $$;
grant execute on function is_task_photo(text) to authenticated;

-- ---------- המרת גאנט ישן למבנה אחד, בלי מחיקה ----------
create or replace function migrate_old_gantt(pid uuid)
returns int
language plpgsql security definer set search_path = public as
$$ declare p projects; n int := 0; g record; ws date; wk int; begin
  if not is_staff() then return 0; end if;
  select * into p from projects where id = pid;
  if p.id is null then return 0; end if;
  ws := coalesce(p.sched_start, (select min(start_date) from gantt_items where project_id = pid), current_date);
  ws := ws - extract(dow from ws)::int;
  update projects set sched_start = coalesce(sched_start, ws),
    sched_weeks = greatest(coalesce(sched_weeks,1),
      coalesce((select ceil((max(end_date) - ws + 1) / 7.0)::int from gantt_items where project_id = pid),1)),
    gantt_migrated_at = now()
  where id = pid;
  for g in select * from gantt_items where project_id = pid order by start_date, end_date loop
    wk := greatest(1, floor((g.start_date - ws) / 7)::int + 1);
    insert into sched_rows (
      project_id, section, title, targets, actual, sort, milestone, note,
      weight, planned_start, planned_end, status, progress_mode, legacy_gantt_id, client_visible
    ) values (
      pid, 'contractor', left(coalesce(nullif(trim(g.title),''),'שלב'), 300),
      jsonb_build_object(wk::text, coalesce(g.pct,0)), coalesce(g.pct,0),
      coalesce((select max(sort)+1 from sched_rows where project_id = pid),0),
      coalesce(nullif(trim(g.milestone),''),'') <> '',
      nullif(concat_ws(' · ', nullif(trim(g.notes),''), nullif(trim(g.client_task),'')), ''),
      greatest(1, g.end_date - g.start_date + 1), g.start_date, g.end_date,
      case when coalesce(g.pct,0) >= 100 then 'done' when coalesce(g.pct,0) > 0 then 'in_progress' else 'not_started' end,
      'calculated', g.id, false
    ) on conflict (legacy_gantt_id) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
grant execute on function migrate_old_gantt(uuid) to authenticated;

-- ---------- תזכורת חמישי אחר הצהריים ----------
-- קלוד/מוישי: לתזמן קריאה לפונקציה הזו בחמישי 15:00 Asia/Jerusalem
-- (Edge Function/cron חיצוני או pg_cron עם המרת אזור זמן ובדיקת שעון קיץ).
-- באפליקציה יש גם באנר גיבוי בחמישי אחר הצהריים.
create or replace function create_weekly_update_reminders()
returns int
language plpgsql security definer set search_path = public as
$$ declare n int; ws date := current_date - extract(dow from current_date)::int; begin
  insert into reminders (user_id, ref, title, body, remind_at)
  select pr.id, 'weekly:' || p.id || ':' || ws,
         'עדכון שבועי: ' || p.name,
         'מוישי, אשר מה הושלם, מה נתקע ומה השבוע הבא. אמתי רואה חריגים.',
         now()
  from projects p
  cross join profiles pr
  where pr.role in ('admin','team')
    and p.status not in ('הסתיים','סיום')
    and exists (select 1 from sched_rows r where r.project_id = p.id)
    and not exists (
      select 1 from weekly_updates u
      where u.project_id = p.id and u.week_start = ws and u.status = 'approved'
    )
    and not exists (
      select 1 from reminders x where x.user_id = pr.id and x.ref = 'weekly:' || p.id || ':' || ws
    );
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function create_weekly_update_reminders() from public, anon, authenticated;

