-- ===================== part39_open_items_infra.sql =====================
-- "כדי שנוכל להתקדם", תיק תשתיות, ומחזור חיי גישה ללקוח ולאדריכלית. להריץ אחרי part36-38. בטוח להרצה חוזרת.

-- ---------- גישה: פעיל / נמסר (רק תיק תשתיות) / סגור ----------
alter table client_projects add column if not exists access text not null default 'active';
alter table client_projects add column if not exists access_until date;
alter table client_projects add column if not exists access_changed_at timestamptz;
alter table client_projects add column if not exists access_changed_by uuid;
do $$ begin
  alter table client_projects add constraint client_projects_access_check check (access in ('active','handover','revoked'));
exception when duplicate_object then null; end $$;

-- כל ההרשאות של לקוח ואדריכלית עוברות כאן, ולכן סגירה חוסמת הכול מיד, גם בשליפה ישירה.
create or replace function my_client_project(pid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from client_projects where user_id = auth.uid() and project_id = pid
     and access = 'active' and (access_until is null or access_until >= (now() at time zone 'Asia/Jerusalem')::date)) $$;
create or replace function my_infra_project(pid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select my_role() = 'client' and exists (select 1 from client_projects where user_id = auth.uid() and project_id = pid
     and access in ('active','handover') and (access_until is null or access_until >= (now() at time zone 'Asia/Jerusalem')::date)) $$;
revoke execute on function my_infra_project(uuid) from public, anon;
grant execute on function my_infra_project(uuid) to authenticated;

drop function if exists client_projects_safe();
create function client_projects_safe()
returns table(id uuid, name text, address text, status text, sched_start date, sched_weeks int, sched_goal text, contract_target_date date, access text, created_at timestamptz)
language sql security definer stable set search_path = public as
$$ select p.id, p.name, p.address, p.status,
     case when a.act then p.sched_start end, case when a.act then p.sched_weeks end, case when a.act then p.sched_goal end, case when a.act then p.contract_target_date end,
     case when a.act then 'active' else 'handover' end, p.created_at
   from projects p cross join lateral (select my_client_project(p.id) as act, my_infra_project(p.id) as inf) a
   where my_role() in ('client','architect') and (a.act or a.inf) $$;
revoke execute on function client_projects_safe() from public, anon;
grant execute on function client_projects_safe() to authenticated;

drop trigger if exists trg_audit_cp on client_projects;
create trigger trg_audit_cp after insert or update or delete on client_projects for each row execute function audit_row();

-- ---------- משימות שמחכות ללקוח / לאדריכלית ----------
alter table resp_items add column if not exists kind text not null default 'do';
alter table resp_items add column if not exists due date;
alter table resp_items add column if not exists plan_id uuid references plans(id) on delete set null;
alter table resp_items add column if not exists published boolean not null default false;
alter table resp_items add column if not exists done_by uuid;
alter table resp_items add column if not exists reply_file text;
alter table resp_items add column if not exists reply_file_name text;
alter table resp_items add column if not exists reminded_at timestamptz;
do $$ begin
  alter table resp_items add constraint resp_items_kind_check check (kind in ('do','approve'));
exception when duplicate_object then null; end $$;

create or replace function my_open_item(rid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from resp_items i where i.id = rid and i.published and my_client_project(i.project_id)
     and ((my_role() = 'client' and i.grp in ('client','client_supply')) or (my_role() = 'architect' and i.grp = 'architect'))) $$;
revoke execute on function my_open_item(uuid) from public, anon;
grant execute on function my_open_item(uuid) to authenticated;
drop policy if exists "client sees resp" on resp_items;
create policy "client sees resp" on resp_items for select using (my_open_item(id));

-- סימון בוצע / אישור, עם זהות וזמן. פריט שכבר אושר לא נפתח מחדש על ידי הלקוח.
create or replace function client_set_resp(rid uuid, is_done boolean, txt text) returns void
language plpgsql security definer set search_path = public as
$$ declare it resp_items; begin
  if not my_open_item(rid) then return; end if;
  select * into it from resp_items where id = rid for update;
  if it.done and it.kind = 'approve' then return; end if;
  update resp_items set done = is_done, done_at = case when is_done then now() end, done_by = case when is_done then auth.uid() end,
    reply = coalesce(nullif(txt,''), reply) where id = rid;
  perform notify_staff(case when my_role() = 'architect' then 'האדריכלית עדכנה' else 'הלקוח עדכן' end,
    it.item || case when is_done and it.kind = 'approve' then ' – אושר' when is_done then ' – בוצע' else '' end || coalesce(' · ' || nullif(txt,''), '') || ' · ' || (select name from projects where id = it.project_id),
    'resp:' || rid || ':' || extract(epoch from clock_timestamp())::bigint);
end $$;
revoke execute on function client_set_resp(uuid, boolean, text) from public, anon;
grant execute on function client_set_resp(uuid, boolean, text) to authenticated;

create or replace function client_resp_file(rid uuid, path text, fname text) returns void
language plpgsql security definer set search_path = public as
$$ begin
  if not my_open_item(rid) or path not like 'replies/' || auth.uid()::text || '/%' then raise exception 'not allowed'; end if;
  update resp_items set reply_file = path, reply_file_name = left(fname, 200) where id = rid;
  perform notify_staff('התקבל קובץ', (select i.item || ' · ' || p.name from resp_items i join projects p on p.id = i.project_id where i.id = rid),
    'resp:' || rid || ':' || extract(epoch from clock_timestamp())::bigint);
end $$;
revoke execute on function client_resp_file(uuid, text, text) from public, anon;
grant execute on function client_resp_file(uuid, text, text) to authenticated;
drop policy if exists "client replies upload" on storage.objects;
create policy "client replies upload" on storage.objects for insert with check (
  bucket_id = 'photos' and my_role() in ('client','architect') and name like 'replies/' || auth.uid()::text || '/%');

-- הודעה למי שהמשימה פורסמה אליו
create or replace function notify_open_item() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if new.published and not new.done and new.grp <> 'office' and (tg_op = 'INSERT' or not old.published) then
    insert into reminders (user_id, ref, title, body, remind_at)
    select c.user_id, 'open:' || new.id, 'כדי שנוכל להתקדם', new.item || coalesce(' · עד ' || to_char(new.due, 'DD.MM'), ''), now()
    from client_projects c join profiles p on p.id = c.user_id
    where c.project_id = new.project_id and c.access = 'active' and (c.access_until is null or c.access_until >= current_date)
      and ((new.grp = 'architect' and p.role = 'architect') or (new.grp in ('client','client_supply') and p.role = 'client'));
  end if;
  return new;
end $$;
drop trigger if exists open_item_notify on resp_items;
create trigger open_item_notify after insert or update of published on resp_items for each row execute function notify_open_item();

-- תזכורת למה שעבר את התאריך: פעם ב-3 ימים, ללקוח/אדריכלית
create or replace function remind_open_items() returns int
language plpgsql security definer set search_path = public as
$$ declare n int; d date := (now() at time zone 'Asia/Jerusalem')::date; begin
  with l as (
    update resp_items set reminded_at = now()
    where published and not coalesce(done,false) and due < d and (reminded_at is null or reminded_at < now() - interval '70 hours') returning *)
  insert into reminders (user_id, ref, title, body, remind_at)
  select c.user_id, 'open:' || l.id || ':' || d, 'תזכורת: כדי שנוכל להתקדם', l.item, now()
  from l join client_projects c on c.project_id = l.project_id and c.access = 'active' and (c.access_until is null or c.access_until >= d)
  join profiles p on p.id = c.user_id and ((l.grp = 'architect' and p.role = 'architect') or (l.grp in ('client','client_supply') and p.role = 'client'));
  get diagnostics n = row_count; return n;
end $$;
revoke execute on function remind_open_items() from public, anon, authenticated;

-- ---------- תיק תשתיות ----------
create table if not exists infra_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  system text not null, room text not null, note text,
  stage_id uuid references sched_rows(id) on delete set null,
  not_relevant boolean not null default false,
  published boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (project_id, system, room)
);
alter table docs add column if not exists infra_item_id uuid references infra_items(id) on delete set null;
create index if not exists docs_infra_item on docs(infra_item_id);
create index if not exists infra_items_stage on infra_items(stage_id);
alter table infra_items enable row level security;
drop policy if exists "staff all" on infra_items;
create policy "staff all" on infra_items for all using (is_staff()) with check (is_staff());
drop policy if exists "client sees infra" on infra_items;
create policy "client sees infra" on infra_items for select using (published and my_infra_project(project_id));
do $$ begin alter publication supabase_realtime add table infra_items; exception when others then null; end $$;

create or replace function infra_doc_visible(iid uuid, pid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select iid is not null and my_infra_project(pid) and exists (select 1 from infra_items i where i.id = iid and i.project_id = pid and i.published) $$;
revoke execute on function infra_doc_visible(uuid, uuid) from public, anon;
grant execute on function infra_doc_visible(uuid, uuid) to authenticated;
drop policy if exists "client sees infra docs" on docs;
create policy "client sees infra docs" on docs for select using (infra_doc_visible(infra_item_id, project_id));

create or replace function client_file(n text) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from docs d where d.photo = n and (
       (my_client_project(d.project_id) and d.client_visible and my_role() in ('client','architect')) or infra_doc_visible(d.infra_item_id, d.project_id)))
   or exists (select 1 from plans p where p.file_path = n and my_client_project(p.project_id) and (
       (my_role() = 'client' and p.client_visible)
       or (my_role() = 'architect' and coalesce(p.kind, 'תוכנית') in ('תוכנית','היתר') and (p.architect_visible or p.uploaded_by = auth.uid())))) $$;

-- שלב שחייב תיעוד: אם יש לו רשימת תשתיות, כל הפריטים הרלוונטיים חייבים צילום. אחרת מספיק צילום אחד שמקושר לשלב.
create or replace function enforce_infrastructure_gate() returns trigger
language plpgsql security definer set search_path = public as
$$ declare ok boolean; begin
  if new.requires_infrastructure_doc and (new.status = 'done' or coalesce(new.actual,0) >= 100 or coalesce(new.manual_pct,0) >= 100)
     and coalesce(trim(new.infrastructure_exception_reason),'') = ''
     and (tg_op = 'INSERT' or old.status <> 'done') then
    if exists (select 1 from infra_items i where i.stage_id = new.id) then
      ok := not exists (select 1 from infra_items i where i.stage_id = new.id and not i.not_relevant
        and not exists (select 1 from docs d where d.infra_item_id = i.id and (d.photo is not null or d.link is not null)));
    else
      ok := exists (select 1 from docs d where d.stage_id = new.id and d.project_id = new.project_id and d.photo is not null);
    end if;
    if not ok then raise exception 'אי אפשר לסגור שלב בלי תיעוד תשתית, אלא בחריגה מאושרת עם סיבה'; end if;
  end if;
  if coalesce(trim(new.infrastructure_exception_reason),'') <> '' and (new.infrastructure_exception_by is null or new.infrastructure_exception_at is null) then
    raise exception 'חריגת תיעוד תשתית דורשת מאשר וחותמת זמן';
  end if;
  if new.progress_mode = 'manual' and coalesce(trim(new.manual_reason),'') = '' then raise exception 'עקיפה ידנית דורשת סיבה'; end if;
  return new;
end $$;

-- ---------- תזמון: תזכורות פתוחות כל יום ב-10:00, עדכון שבועי בחמישי 15:00 (שעון ישראל) ----------
create or replace function feder_hourly_jobs() returns void
language plpgsql security definer set search_path = public as
$$ declare t timestamp := now() at time zone 'Asia/Jerusalem'; begin
  if extract(hour from t) = 10 and extract(dow from t) not in (5,6) then perform remind_open_items(); end if;
  if extract(hour from t) = 15 and extract(dow from t) = 4 then perform create_weekly_update_reminders(); end if;
end $$;
revoke execute on function feder_hourly_jobs() from public, anon, authenticated;
do $$ begin perform cron.schedule('feder-hourly', '5 * * * *', 'select public.feder_hourly_jobs()'); exception when others then raise notice 'cron not available'; end $$;

-- הפונקציות החדשות לא פתוחות למי שלא מחובר
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'is_worker','worker_project','stage_progress','worker_tasks','worker_stages','worker_set_done','worker_add_doc','worker_weekly_input','is_task_photo','migrate_old_gantt',
    'payment_milestones_for_staff','client_change_ok','client_file','my_client_project') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'enforce_infrastructure_gate','sync_stage_actual','payment_ready_from_stage','payment_event_log','notify_open_item','lock_approved_change') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
