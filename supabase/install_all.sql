-- התקנה מרוכזת: part14 עד part30 (אפליקציה 52 + בוט 12.11.26). בטוח להרצה חוזרת – אפשר להריץ גם אם חלק כבר הורץ.
-- Supabase > SQL Editor > New query > להדביק הכול > Run

-- ===================== part14_arabic.sql =====================
alter table projects add column if not exists name_ar text;
alter table projects add column if not exists address_ar text;
alter table tasks add column if not exists notes_ar text;

drop function if exists worker_tasks();
create or replace function worker_tasks()
returns table(id uuid, title text, title_ar text, notes text, notes_ar text, status text, due date, project_id uuid, project_name text, project_name_ar text, assignee_id uuid, assignee_name text, mine boolean)
language sql security definer stable set search_path = public as
$$ select t.id, t.title, t.title_ar, t.notes, t.notes_ar, t.status, t.due, t.project_id, p.name, p.name_ar, t.assignee_id,
          coalesce(m.name_ar, m.name),
          (m.user_id = auth.uid())
   from tasks t
   left join projects p on p.id = t.project_id
   left join team_members m on m.id = t.assignee_id
   where exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker') $$;

drop function if exists worker_projects();
create or replace function worker_projects()
returns table(id uuid, name text, name_ar text, status text, address text, address_ar text)
language sql security definer stable set search_path = public as
$$ select p.id, p.name, p.name_ar, p.status, p.address, p.address_ar from projects p
   where exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker') $$;

grant execute on function worker_tasks() to authenticated;
grant execute on function worker_projects() to authenticated;

-- ===================== part15_delete_user.sql =====================
create or replace function admin_delete_user(uid uuid)
returns void
language plpgsql security definer set search_path = public, auth as
$$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then
    raise exception 'not allowed';
  end if;
  if uid = auth.uid() then
    raise exception 'cannot delete yourself';
  end if;
  update team_members set user_id = null where user_id = uid;
  delete from client_projects where user_id = uid;
  delete from push_subscriptions where user_id = uid;
  update messages set sender = null where sender = uid;
  delete from profiles where id = uid;
  delete from auth.users where id = uid;
end
$$;
grant execute on function admin_delete_user(uuid) to authenticated;

-- ===================== part16_status.sql =====================
update projects set status = 'הסתיים' where status = 'סיום';

-- ===================== part17_task_time.sql =====================
alter table tasks add column if not exists due_time text;

-- ===================== part18_task_media_meeting.sql =====================
alter table tasks add column if not exists due_time text;
alter table tasks add column if not exists kind text;
alter table tasks add column if not exists event_id uuid;
alter table tasks add column if not exists photo text;

-- ===================== part19_worker_media.sql =====================
drop function if exists worker_tasks();
create or replace function worker_tasks()
returns table(id uuid, title text, title_ar text, notes text, notes_ar text, status text, due date, due_time text, kind text, photo text, project_id uuid, project_name text, project_name_ar text, assignee_id uuid, assignee_name text, mine boolean)
language sql security definer stable set search_path = public as
$$ select t.id, t.title, t.title_ar, t.notes, t.notes_ar, t.status, t.due, t.due_time, t.kind, t.photo, t.project_id, p.name, p.name_ar, t.assignee_id,
          coalesce(m.name_ar, m.name),
          (m.user_id = auth.uid())
   from tasks t
   left join projects p on p.id = t.project_id
   left join team_members m on m.id = t.assignee_id
   where t.status <> 'ממתין להחלטה'
     and exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker') $$;
grant execute on function worker_tasks() to authenticated;

create or replace function is_task_photo(n text)
returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker')
      and exists (select 1 from tasks t where t.photo = n and t.status <> 'ממתין להחלטה') $$;
grant execute on function is_task_photo(text) to authenticated;

drop policy if exists "worker task photos" on storage.objects;
create policy "worker task photos" on storage.objects for select
  using (bucket_id = 'photos' and is_task_photo(name));

-- ===================== part20_task_area.sql =====================
alter table tasks add column if not exists area text;

-- ===================== part21_order_docs.sql =====================
alter table supplier_docs add column if not exists order_id uuid references orders(id) on delete cascade;

-- ===================== part22_worker_access.sql =====================
-- אילו פרויקטים עובד שטח רואה + רק משימות שמשויכות אליו
create table if not exists worker_access (
  user_id uuid references auth.users on delete cascade,
  project_id uuid references projects on delete cascade,
  primary key (user_id, project_id)
);
alter table worker_access enable row level security;
drop policy if exists "staff all" on worker_access;
create policy "staff all" on worker_access for all using (is_staff()) with check (is_staff());
do $$ begin
  begin alter publication supabase_realtime add table worker_access; exception when others then null; end;
end $$;

-- כרגע: כל עובד שטח קיים רואה את כל הפרויקטים הקיימים (אפשר לשנות במסך המשתמשים)
insert into worker_access (user_id, project_id)
select pr.id, p.id from profiles pr cross join projects p where pr.role = 'worker'
on conflict do nothing;

drop function if exists worker_tasks();
create or replace function worker_tasks()
returns table(id uuid, title text, title_ar text, notes text, notes_ar text, status text, due date, due_time text, kind text, photo text, project_id uuid, project_name text, project_name_ar text, assignee_id uuid, assignee_name text, mine boolean)
language sql security definer stable set search_path = public as
$$ select t.id, t.title, t.title_ar, t.notes, t.notes_ar, t.status, t.due, t.due_time, t.kind, t.photo, t.project_id, p.name, p.name_ar, t.assignee_id,
          coalesce(m.name_ar, m.name),
          true
   from tasks t
   join team_members m on m.id = t.assignee_id and m.user_id = auth.uid()
   left join projects p on p.id = t.project_id
   where t.status <> 'ממתין להחלטה'
     and exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker')
     and exists (select 1 from worker_access a where a.user_id = auth.uid() and a.project_id = t.project_id) $$;
grant execute on function worker_tasks() to authenticated;

drop function if exists worker_projects();
create or replace function worker_projects()
returns table(id uuid, name text, name_ar text, status text, address text, address_ar text)
language sql security definer stable set search_path = public as
$$ select p.id, p.name, p.name_ar, p.status, p.address, p.address_ar from projects p
   where exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker')
     and exists (select 1 from worker_access a where a.user_id = auth.uid() and a.project_id = p.id) $$;
grant execute on function worker_projects() to authenticated;

create or replace function worker_set_done(tid uuid, is_done boolean)
returns void
language plpgsql security definer set search_path = public as
$$ begin
  if not exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker') then return; end if;
  update tasks set status = case when is_done then 'הושלם' else 'לביצוע' end,
                   done_at = case when is_done then now() else null end
  where id = tid
    and exists (select 1 from team_members m where m.id = tasks.assignee_id and m.user_id = auth.uid());
end $$;
grant execute on function worker_set_done(uuid, boolean) to authenticated;

create or replace function is_task_photo(n text)
returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker')
      and exists (select 1 from tasks t join team_members m on m.id = t.assignee_id and m.user_id = auth.uid()
                  where t.photo = n and t.status <> 'ממתין להחלטה') $$;
grant execute on function is_task_photo(text) to authenticated;

-- ===================== part23_doc_links.sql =====================
alter table docs add column if not exists link text;
alter table supplier_docs add column if not exists link text;

-- ===================== part24_gantt.sql =====================
create table if not exists gantt_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete cascade,
  title text not null,
  start_date date not null,
  end_date date not null,
  area text default 'כללי',
  pct integer default 0,
  notes text,
  created_at timestamptz default now()
);
alter table gantt_items enable row level security;
drop policy if exists "staff all" on gantt_items;
create policy "staff all" on gantt_items for all using (is_staff()) with check (is_staff());
do $$ begin
  begin alter publication supabase_realtime add table gantt_items; exception when others then null; end;
end $$;

-- ===================== part25_schedule.sql =====================
alter table gantt_items add column if not exists milestone text;
alter table gantt_items add column if not exists client_task text;
alter table gantt_items add column if not exists color text;

-- ===================== part26_speed.sql =====================
-- אינדקסים להאצת שליפות (בטוח להרצה חוזרת)
create index if not exists idx_tasks_project on tasks(project_id);
create index if not exists idx_tasks_assignee on tasks(assignee_id);
create index if not exists idx_tasks_created on tasks(created_at desc);
create index if not exists idx_expenses_project on expenses(project_id);
create index if not exists idx_expenses_created on expenses(created_at desc);
create index if not exists idx_docs_project on docs(project_id);
create index if not exists idx_messages_project on messages(project_id, created_at desc);
create index if not exists idx_orders_project on orders(project_id);
create index if not exists idx_events_start on events(start_at);
create index if not exists idx_plans_project on plans(project_id);
create index if not exists idx_project_suppliers_project on project_suppliers(project_id);
create index if not exists idx_supplier_docs_order on supplier_docs(order_id);
create index if not exists idx_supplier_docs_project on supplier_docs(project_id);
create index if not exists idx_gantt_project on gantt_items(project_id);
create index if not exists idx_reminders_due on reminders(remind_at) where sent = false;

-- ===================== part27_ceo.sql =====================
-- part27: CEO role (מנכ"ל). Safe to run more than once.
-- The CEO opens on his own dashboard and has the same access as the team.
alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('pending','admin','team','ceo','accountant','client','worker','architect'));

create or replace function is_staff() returns boolean
language sql security definer stable set search_path = public as
$$ select exists(select 1 from profiles where id = auth.uid() and role in ('admin','team','ceo')) $$;

-- ===================== part28_v52.sql =====================
-- part28 (גרסה 52): משימה לכמה אנשים, תוכניות ומסמכים, גאנט בסגנון עמית, אחריות ואספקות,
-- אזור לקוח, אדריכלית, תשלומים ובקשות שינוי. בטוח להרצה חוזרת.

-- ===== תפקידים =====
alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('pending','admin','team','ceo','accountant','client','worker','architect'));

create or replace function my_role() returns text
language sql security definer stable set search_path = public as
$$ select role from profiles where id = auth.uid() $$;
grant execute on function my_role() to authenticated;

-- ===== משימה לכמה אנשים =====
alter table tasks add column if not exists assignee_ids jsonb default '[]'::jsonb;
update tasks set assignee_ids = jsonb_build_array(assignee_id::text)
  where assignee_id is not null and (assignee_ids is null or assignee_ids = '[]'::jsonb);
alter table tasks add column if not exists client_visible boolean default false;
alter table team_members add column if not exists email text;

-- עובד שטח רואה משימה גם כשהוא אחד מכמה אחראים
drop function if exists worker_tasks();
create or replace function worker_tasks()
returns table(id uuid, title text, title_ar text, notes text, notes_ar text, status text, due date, due_time text, kind text, photo text, project_id uuid, project_name text, project_name_ar text, assignee_id uuid, assignee_name text, mine boolean)
language sql security definer stable set search_path = public as
$$ select t.id, t.title, t.title_ar, t.notes, t.notes_ar, t.status, t.due, t.due_time, t.kind, t.photo, t.project_id, p.name, p.name_ar, m.id,
          coalesce(m.name_ar, m.name), true
   from tasks t
   join team_members m on m.user_id = auth.uid() and (m.id = t.assignee_id or coalesce(t.assignee_ids,'[]'::jsonb) ? m.id::text)
   left join projects p on p.id = t.project_id
   where t.status <> 'ממתין להחלטה'
     and exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker')
     and exists (select 1 from worker_access a where a.user_id = auth.uid() and a.project_id = t.project_id) $$;
grant execute on function worker_tasks() to authenticated;

create or replace function worker_set_done(tid uuid, is_done boolean)
returns void
language plpgsql security definer set search_path = public as
$$ begin
  if not exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker') then return; end if;
  update tasks set status = case when is_done then 'הושלם' else 'לביצוע' end,
                   done_at = case when is_done then now() else null end
  where id = tid
    and exists (select 1 from team_members m where m.user_id = auth.uid()
                and (m.id = tasks.assignee_id or coalesce(tasks.assignee_ids,'[]'::jsonb) ? m.id::text));
end $$;
grant execute on function worker_set_done(uuid, boolean) to authenticated;

create or replace function is_task_photo(n text)
returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'worker')
      and exists (select 1 from tasks t join team_members m on m.user_id = auth.uid()
                    and (m.id = t.assignee_id or coalesce(t.assignee_ids,'[]'::jsonb) ? m.id::text)
                  where t.photo = n and t.status <> 'ממתין להחלטה') $$;
grant execute on function is_task_photo(text) to authenticated;

-- ===== תוכניות ומסמכים + מה הלקוח רואה =====
alter table plans add column if not exists kind text default 'תוכנית';
alter table plans add column if not exists client_visible boolean default false;
alter table plans add column if not exists uploaded_by uuid;
alter table docs add column if not exists client_visible boolean default false;

-- ===== גאנט בסגנון עמית =====
alter table projects add column if not exists sched_start date;
alter table projects add column if not exists sched_weeks int default 5;
alter table projects add column if not exists sched_goal text;

create table if not exists sched_rows (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete cascade,
  section text default 'contractor',          -- contractor | client
  title text not null,
  targets jsonb default '{}'::jsonb,          -- {"1":70,"2":100}  (null = פס בלי אחוז)
  actual int default 0,                       -- ביצוע בפועל %
  done boolean default false,                 -- לשורות לקוח/אדריכלית
  urgent boolean default false,               -- "מיידי"
  milestone boolean default false,            -- כוכב
  assignee_id uuid,
  note text,
  sort int default 0,
  updated_at timestamptz default now(),
  created_at timestamptz default now()
);
create table if not exists resp_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete cascade,
  grp text default 'client',                  -- client | client_supply | architect | office
  item text not null,
  note text,
  stage text,
  week int,
  urgent boolean default false,
  done boolean default false,
  done_at timestamptz,
  reply text,                                 -- תשובת לקוח/אדריכלית
  sort int default 0,
  created_at timestamptz default now()
);
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete cascade,
  title text not null,
  amount numeric,
  due date,
  paid boolean default false,
  paid_at date,
  note text,
  created_at timestamptz default now()
);
create table if not exists change_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects on delete cascade,
  user_id uuid default auth.uid(),
  body text not null,
  status text default 'חדש',                  -- חדש | הצעת מחיר | אושר | נדחה | בוצע
  price numeric,
  reply text,
  client_ok boolean,
  created_at timestamptz default now()
);
alter table project_suppliers add column if not exists client_added boolean default false;

do $$ declare t text; begin
  foreach t in array array['sched_rows','resp_items','payments','change_requests'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "staff all" on %I', t);
    execute format('create policy "staff all" on %I for all using (is_staff()) with check (is_staff())', t);
    begin execute format('alter publication supabase_realtime add table %I', t); exception when others then null; end;
  end loop;
end $$;

-- לקוח ואדריכלית (משויכים דרך client_projects)
drop policy if exists "client sees sched" on sched_rows;
create policy "client sees sched" on sched_rows for select using (my_client_project(project_id));
drop policy if exists "client sees resp" on resp_items;
create policy "client sees resp" on resp_items for select using (my_client_project(project_id) and (
  (my_role() = 'client' and grp in ('client','client_supply')) or (my_role() = 'architect' and grp = 'architect')));
drop policy if exists "client sees payments" on payments;
create policy "client sees payments" on payments for select using (my_client_project(project_id) and my_role() = 'client');
drop policy if exists "client sees changes" on change_requests;
create policy "client sees changes" on change_requests for select using (my_client_project(project_id) and my_role() = 'client');
drop policy if exists "client adds change" on change_requests;
create policy "client adds change" on change_requests for insert with check (my_client_project(project_id) and my_role() = 'client' and user_id = auth.uid());

-- תיעוד: הלקוח רואה רק מה שסומן "גלוי ללקוח"
drop policy if exists "client sees docs" on docs;
create policy "client sees docs" on docs for select using (my_client_project(project_id) and (client_visible or my_role() = 'architect'));
-- תוכניות ומסמכים: לקוח – רק מה שסומן; אדריכלית – הכול בפרויקטים שלה + העלאה
drop policy if exists "client sees plans" on plans;
create policy "client sees plans" on plans for select using (my_client_project(project_id) and (client_visible or my_role() = 'architect'));
drop policy if exists "architect adds plans" on plans;
create policy "architect adds plans" on plans for insert with check (my_client_project(project_id) and my_role() = 'architect');
-- ספקים שהלקוח הוסיף
drop policy if exists "client sees own psup" on project_suppliers;
create policy "client sees own psup" on project_suppliers for select using (my_client_project(project_id) and client_added);
drop policy if exists "client sees own suppliers" on suppliers;
create policy "client sees own suppliers" on suppliers for select using (exists (select 1 from project_suppliers ps where ps.supplier_id = suppliers.id and ps.client_added and my_client_project(ps.project_id)));

-- קבצים: לקוח/אדריכלית רואים רק קבצים של מה שמותר להם; אדריכלית מעלה לתיקיית plans
create or replace function client_file(n text) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from docs d where d.photo = n and my_client_project(d.project_id) and (d.client_visible or my_role() = 'architect'))
       or exists (select 1 from plans p where p.file_path = n and my_client_project(p.project_id) and (p.client_visible or my_role() = 'architect')) $$;
grant execute on function client_file(text) to authenticated;
drop policy if exists "client files" on storage.objects;
create policy "client files" on storage.objects for select using (bucket_id = 'photos' and client_file(name));
drop policy if exists "architect uploads" on storage.objects;
create policy "architect uploads" on storage.objects for insert with check (bucket_id = 'photos' and my_role() = 'architect' and name like 'plans/%');

-- התראה לצוות (משמש את פעולות הלקוח/האדריכלית)
create or replace function notify_staff(t text, b text, r text) returns void
language sql security definer set search_path = public as
$$ insert into reminders (user_id, ref, title, body, remind_at)
   select id, r, t, b, now() from profiles where role in ('admin','team') $$;

-- לקוח/אדריכלית מסמנים פריט אחריות כבוצע + תשובה
create or replace function client_set_resp(rid uuid, is_done boolean, txt text) returns void
language plpgsql security definer set search_path = public as
$$ declare it resp_items; begin
  select * into it from resp_items where id = rid;
  if it.id is null or not my_client_project(it.project_id) then return; end if;
  if not ((my_role() = 'client' and it.grp in ('client','client_supply')) or (my_role() = 'architect' and it.grp = 'architect')) then return; end if;
  update resp_items set done = is_done, done_at = case when is_done then now() else null end,
         reply = coalesce(nullif(txt,''), reply) where id = rid;
  perform notify_staff(case when my_role() = 'architect' then 'האדריכלית עדכנה' else 'הלקוח עדכן' end,
    it.item || case when is_done then ' – בוצע' else '' end || coalesce(' · ' || nullif(txt,''), '') || ' · ' || (select name from projects where id = it.project_id),
    'resp:' || rid || ':' || extract(epoch from now())::bigint);
end $$;
grant execute on function client_set_resp(uuid, boolean, text) to authenticated;

-- לקוח מאשר/דוחה הצעת מחיר לבקשת שינוי
create or replace function client_change_ok(cid uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as
$$ declare c change_requests; begin
  select * into c from change_requests where id = cid;
  if c.id is null or not my_client_project(c.project_id) or my_role() <> 'client' then return; end if;
  update change_requests set client_ok = ok, status = case when ok then 'אושר' else 'נדחה' end where id = cid;
  perform notify_staff(case when ok then 'הלקוח אישר שינוי' else 'הלקוח דחה שינוי' end, c.body || ' · ' || (select name from projects where id = c.project_id),
    'chg:' || cid || ':' || extract(epoch from now())::bigint);
end $$;
grant execute on function client_change_ok(uuid, boolean) to authenticated;

-- לקוח מוסיף ספק לפרויקט שלו (בלי כפילויות לפי טלפון)
create or replace function client_add_supplier(pid uuid, sname text, sfield text, sphone text) returns uuid
language plpgsql security definer set search_path = public as
$$ declare sid uuid; digits text := regexp_replace(coalesce(sphone,''), '\D', '', 'g'); begin
  if not my_client_project(pid) or my_role() <> 'client' or coalesce(trim(sname),'') = '' then return null; end if;
  if length(digits) >= 9 then
    select id into sid from suppliers where right(regexp_replace(coalesce(phone,''), '\D', '', 'g'), 9) = right(digits, 9) limit 1;
  end if;
  if sid is null then
    insert into suppliers (name, field, phone, notes) values (trim(sname), nullif(trim(sfield),''), nullif(trim(sphone),''), 'נוסף ע״י הלקוח') returning id into sid;
  end if;
  insert into project_suppliers (project_id, supplier_id, client_added) values (pid, sid, true)
    on conflict (project_id, supplier_id) do update set client_added = true;
  perform notify_staff('הלקוח הוסיף ספק', trim(sname) || coalesce(' · ' || nullif(trim(sfield),''), '') || ' · ' || (select name from projects where id = pid),
    'csup:' || sid || ':' || extract(epoch from now())::bigint);
  return sid;
end $$;
grant execute on function client_add_supplier(uuid, text, text, text) to authenticated;

-- התראה לצוות כשלקוח שולח הודעה או בקשת שינוי
create or replace function notify_client_msg() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if exists (select 1 from profiles where id = auth.uid() and role in ('client','architect')) then
    perform notify_staff(case when tg_table_name = 'change_requests' then 'בקשת שינוי מהלקוח' else 'הודעה מהלקוח' end,
      left(coalesce(new.body,''), 120) || ' · ' || (select name from projects where id = new.project_id),
      'cmsg:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists client_msg_notify on messages;
create trigger client_msg_notify after insert on messages for each row execute function notify_client_msg();
drop trigger if exists client_chg_notify on change_requests;
create trigger client_chg_notify after insert on change_requests for each row execute function notify_client_msg();

-- אינדקסים
create index if not exists sched_rows_project on sched_rows(project_id);
create index if not exists resp_items_project on resp_items(project_id);
create index if not exists payments_project on payments(project_id);
create index if not exists change_requests_project on change_requests(project_id);

-- התראה לצוות כשאדריכלית מעלה תוכנית
create or replace function notify_arch_plan() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if exists (select 1 from profiles where id = auth.uid() and role = 'architect') then
    perform notify_staff('האדריכלית העלתה קובץ', coalesce(new.title,'') || ' · ' || (select name from projects where id = new.project_id), 'plan:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists arch_plan_notify on plans;
create trigger arch_plan_notify after insert on plans for each row execute function notify_arch_plan();

-- ===================== part29_bot_proactive.sql =====================
-- part29 (בוט 12.11.26): הודעות יוזמות, לקוחות ואדריכליות בוואטסאפ, מתזמן כל רבע שעה. בטוח להרצה חוזרת.

-- טלפון ושם של האדריכלית בכל פרויקט (טלפון הלקוח כבר קיים)
alter table projects add column if not exists architect_name text;
alter table projects add column if not exists architect_phone text;

-- מתי כל מספר כתב לבוט לאחרונה (חלון 24 השעות של וואטסאפ)
create table if not exists wa_window (phone text primary key, last_in timestamptz default now());
-- מה כבר נשלח (כדי לא לשלוח פעמיים) ומצב "באיחור" של כל פרויקט
create table if not exists bot_state (key text primary key, value text, updated_at timestamptz default now());
-- הגדרות פנימיות של הבוט (מפתח למתזמן)
create table if not exists bot_config (key text primary key, value text);
alter table wa_window enable row level security;
alter table bot_state enable row level security;
alter table bot_config enable row level security;   -- בלי מדיניות: רק הבוט (service role) ניגש

insert into bot_config (key, value) values ('cron_key', replace(gen_random_uuid()::text, '-', ''))
  on conflict (key) do nothing;

-- המתזמן: כל רבע שעה הבוט בודק אם צריך לשלוח בוקר טוב / תזכורת לפגישה / סיכום יום / התראת איחור
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin
  perform cron.unschedule('feder-bot');
exception when others then null; end $$;
select cron.schedule('feder-bot', '*/15 * * * *', $cron$
  select net.http_post(
    url := 'https://jaaidfpfeihxfhzxsuak.supabase.co/functions/v1/smooth-worker',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('action', 'cron', 'key', (select value from public.bot_config where key = 'cron_key'))
  );
$cron$);

-- ===================== part30_security.sql (16.11.26) =====================
-- אבטחה: סוגר פונקציות שאסור שיהיו פתוחות למי שלא מחובר (anon).
-- בטוח להרצה חוזרת. חייב לרוץ אחרי כל שאר החלקים (כי drop/create מחזיר הרשאות ברירת מחדל).

-- 1) פונקציות פעולה: רק משתמש מחובר (האפליקציה קוראת להן אחרי כניסה). מי שלא מחובר – חסום.
revoke execute on function public.admin_delete_user(uuid) from public, anon;
revoke execute on function public.client_add_supplier(uuid, text, text, text) from public, anon;
revoke execute on function public.client_change_ok(uuid, boolean) from public, anon;
revoke execute on function public.client_set_resp(uuid, boolean, text) from public, anon;
revoke execute on function public.worker_set_done(uuid, boolean) from public, anon;
revoke execute on function public.worker_tasks() from public, anon;
revoke execute on function public.worker_projects() from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.client_add_supplier(uuid, text, text, text) to authenticated;
grant execute on function public.client_change_ok(uuid, boolean) to authenticated;
grant execute on function public.client_set_resp(uuid, boolean, text) to authenticated;
grant execute on function public.worker_set_done(uuid, boolean) to authenticated;
grant execute on function public.worker_tasks() to authenticated;
grant execute on function public.worker_projects() to authenticated;

-- 2) פונקציות פנימיות (טריגרים והתראות): אף אחד מבחוץ לא קורא להן ישירות.
--    הן ממשיכות לעבוד מתוך הטריגרים ומתוך הפונקציות האחרות.
revoke execute on function public.notify_staff(text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_arch_plan() from public, anon, authenticated;
revoke execute on function public.notify_client_msg() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ===================== part31_leads.sql (20.12.26) =====================
-- ===================== part31_leads.sql =====================
-- לקוחות נכנסים (לידים / CRM): מעקב אחרי לקוח מהפנייה הראשונה ועד הפיכה לפרויקט.
-- בטוח להרצה חוזרת. להריץ ב-Supabase > SQL Editor > Run, לפני או אחרי העלאת הקוד
-- (האפליקציה סובלנית: אם הטבלה עוד לא קיימת, שאר האפליקציה ממשיכה לעבוד).
--
-- הרשאות: רק צוות (admin / team / ceo, לפי is_staff() הקיים) רואה ועורך לידים.
-- עובדי שטח, לקוחות, אדריכליות ורואה חשבון לא מקבלים שום גישה לטבלה,
-- כך שגם סכומי התמחור והרווח הצפוי גלויים לצוות בלבד.

create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  client_name text not null,
  phone text,
  address text,
  work_type text,
  source text default 'המלצה' check (source in ('המלצה','אדריכלית','אחר')),
  source_name text,                       -- מי המליץ / שם האדריכלית
  owner text default 'אבי' check (owner in ('אבי','אמתי')),
  status text not null default 'חדש' check (status in (
    'חדש','ביקשנו תוכניות','תוכניות התקבלו','ביקור שטח שלנו',
    'נשלח לתמחור קבלן','ביקור קבלן בשטח','תמחור התקבל',
    'הצעת מחיר בהכנה','פגישה עם אבי על ההצעה','משא ומתן',
    'חוזה ומקדמה','חוזה קבלן משנה','הפך לפרויקט','לא התקדם','מושהה')),
  plans_url text,
  site_visit_date date,
  site_visit_summary text,
  subcontractor_name text,
  pricing_sent_date date,
  needs_subcontractor_visit boolean not null default false,
  subcontractor_visit_date date,
  subcontractor_quote numeric,
  quote_amount numeric,
  expected_profit numeric generated always as (quote_amount - subcontractor_quote) stored,
  quote_sent_date date,
  avi_meeting_date date,
  next_followup_date date,
  lost_reason text check (lost_reason is null or lost_reason in ('מחיר','זמן','בחר אחר','לא רלוונטי','אחר')),
  return_date date,                       -- מתי לחזור לליד שלא התקדם / מושהה
  notes text,
  project_id uuid references projects on delete set null,
  converted_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- אם הטבלה כבר קיימת מגרסה קודמת של הקובץ, מוסיפים עמודות חסרות בלי למחוק נתונים
alter table leads add column if not exists source_name text;
alter table leads add column if not exists plans_url text;
alter table leads add column if not exists site_visit_summary text;
alter table leads add column if not exists needs_subcontractor_visit boolean not null default false;
alter table leads add column if not exists subcontractor_visit_date date;
alter table leads add column if not exists avi_meeting_date date;
alter table leads add column if not exists lost_reason text;
alter table leads add column if not exists return_date date;
alter table leads add column if not exists project_id uuid references projects on delete set null;
alter table leads add column if not exists converted_at timestamptz;
alter table leads add column if not exists updated_at timestamptz default now();

create index if not exists leads_status_idx on leads (status);
create index if not exists leads_followup_idx on leads (next_followup_date);
create index if not exists leads_owner_idx on leads (owner);
create index if not exists leads_project_idx on leads (project_id);

-- עדכון אוטומטי של updated_at בכל עריכה
create or replace function leads_touch_updated_at() returns trigger
language plpgsql set search_path = public as
$$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists leads_touch on leads;
create trigger leads_touch before update on leads
  for each row execute function leads_touch_updated_at();
-- הפונקציה היא פנימית (טריגר בלבד): לא קוראים לה ישירות מבחוץ
revoke execute on function public.leads_touch_updated_at() from public, anon, authenticated;

alter table leads enable row level security;
drop policy if exists "staff all" on leads;
create policy "staff all" on leads for all using (is_staff()) with check (is_staff());

-- עדכונים חיים בין מכשירים, כמו שאר הטבלאות
do $$ begin
  begin alter publication supabase_realtime add table leads; exception when others then null; end;
end $$;

-- ===================== part32_finance_security.sql (20.12.26) =====================
-- ===================== part32_finance_security.sql (20.12.26) =====================
-- הפרדת כספים: רק מי שמסומן "רואה כספים" (ואדמין/צוות/מנכ"ל) רואה סכומים. יומן פעולות. בטוח להרצה חוזרת.

create table if not exists sec_migrations (key text primary key, at timestamptz default now());
alter table sec_migrations enable row level security;

create table if not exists app_settings (key text primary key, value text);
alter table app_settings enable row level security;   -- בלי מדיניות = רק שרת

alter table profiles add column if not exists finance_access boolean not null default false;   -- כספים מלאים (הצעות, תשלומי לקוח, תקציב, מחירים)
alter table profiles add column if not exists expenses_access boolean not null default false;  -- הוצאות וקבלות בלבד

-- מי רשאי לראות כספים. אם הוגדר fin_mfa=on נדרש גם אימות דו-שלבי (aal2).
create or replace function is_finance() returns boolean
language sql security definer stable set search_path = public as $$
  select exists(select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','team','ceo') and p.finance_access)
    and ( coalesce((select value from app_settings where key = 'fin_mfa'), 'off') <> 'on'
          or coalesce(auth.jwt() ->> 'aal', '') = 'aal2' ) $$;

-- הוצאות וקבלות: כספים מלאים או הרשאת הוצאות
create or replace function is_expenses() returns boolean
language sql security definer stable set search_path = public as $$
  select is_finance() or exists(select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','team','ceo') and p.expenses_access) $$;

-- העברה חד-פעמית: משמרת את המצב הקיים (כל אדמין/צוות/מנכ"ל נשאר עם כספים) עד שמכבים ידנית
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'finance_flag_v1') then
    update profiles set finance_access = true, expenses_access = true where role in ('admin','team','ceo');
    insert into sec_migrations(key) values ('finance_flag_v1');
  end if;
end $$;

-- ערכים כספיים בשדות שיושבים בטבלאות רגילות (תקציב, מחיר שינוי, הצעות ליד) נשמרים בטבלה נפרדת
create table if not exists fin_values (
  tbl text not null, row_id uuid not null, col text not null, val numeric,
  primary key (tbl, row_id, col)
);
alter table fin_values enable row level security;
drop policy if exists "finance all" on fin_values;
create policy "finance all" on fin_values for all using (is_finance()) with check (is_finance());

create or replace function divert_fin() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text; v text; j jsonb := to_jsonb(NEW); upd jsonb := '{}'::jsonb; allowed boolean;
begin
  allowed := (auth.uid() is null) or is_finance();   -- שרת/בוט מותר; משתמש רק אם רואה כספים
  foreach c in array TG_ARGV loop
    v := j ->> c;
    if v is not null then
      if allowed then
        insert into fin_values(tbl, row_id, col, val) values (TG_TABLE_NAME, (j->>'id')::uuid, c, v::numeric)
        on conflict (tbl, row_id, col) do update set val = excluded.val;
      end if;
      upd := upd || jsonb_build_object(c, null);
    elsif TG_OP = 'UPDATE' and auth.uid() is not null and is_finance() then
      delete from fin_values where tbl = TG_TABLE_NAME and row_id = (j->>'id')::uuid and col = c;  -- מחיקה מכוונת
    end if;
  end loop;
  if upd <> '{}'::jsonb then NEW := jsonb_populate_record(NEW, upd); end if;
  return NEW;
end $$;

create or replace function cleanup_fin() returns trigger
language plpgsql security definer set search_path = public as $$
begin delete from fin_values where tbl = TG_TABLE_NAME and row_id = OLD.id; return OLD; end $$;

-- העברת הערכים הקיימים (פעם אחת), ואז איפוס העמודות בטבלאות הרגילות
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'fin_values_v1') then
    insert into fin_values select 'projects', id, 'budget', budget from projects where budget is not null on conflict do nothing;
    insert into fin_values select 'leads', id, 'quote_amount', quote_amount from leads where quote_amount is not null on conflict do nothing;
    insert into fin_values select 'leads', id, 'subcontractor_quote', subcontractor_quote from leads where subcontractor_quote is not null on conflict do nothing;
    insert into sec_migrations(key) values ('fin_values_v1');
  end if;
end $$;

drop trigger if exists trg_fin_projects on projects;
create trigger trg_fin_projects before insert or update on projects for each row execute function divert_fin('budget');
drop trigger if exists trg_fin_leads on leads;
create trigger trg_fin_leads before insert or update on leads for each row execute function divert_fin('quote_amount','subcontractor_quote');
drop trigger if exists trg_fin_clean_p on projects;
create trigger trg_fin_clean_p after delete on projects for each row execute function cleanup_fin();
drop trigger if exists trg_fin_clean_l on leads;
create trigger trg_fin_clean_l after delete on leads for each row execute function cleanup_fin();

-- איפוס העמודות הישנות (אחרי שהערכים הועברו). מבצע פעם אחת.
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'fin_null_v1') then
    update projects set budget = null where budget is not null;
    update leads set quote_amount = null, subcontractor_quote = null where quote_amount is not null or subcontractor_quote is not null;
    insert into sec_migrations(key) values ('fin_null_v1');
  end if;
end $$;

-- הוצאות: למי שיש לו הרשאת הוצאות או כספים מלאים. תשלומי לקוח: כספים מלאים בלבד (הנהלת חשבונות ולקוח נשארים כמו קודם)
drop policy if exists "staff all" on expenses;
drop policy if exists "finance all" on expenses;
create policy "finance all" on expenses for all using (is_expenses()) with check (is_expenses());
drop policy if exists "staff all" on payments;
drop policy if exists "finance all" on payments;
create policy "finance all" on payments for all using (is_finance()) with check (is_finance());

-- בקשות שינוי (כוללות מחיר שהלקוח רואה): שורות מלאות רק למי שרואה כספים מלאים ולקוח; שאר הצוות רואה בלי מחיר
drop policy if exists "staff all" on change_requests;
drop policy if exists "finance all" on change_requests;
create policy "finance all" on change_requests for all using (is_finance()) with check (is_finance());
create or replace function staff_change_requests_no_price() returns table(id uuid, project_id uuid, body text, status text, reply text, client_ok boolean, created_at timestamptz)
language sql security definer stable set search_path = public as $$
  select c.id, c.project_id, c.body, c.status, c.reply, c.client_ok, c.created_at from change_requests c where is_staff() and not is_finance() $$;

-- הגנה: רק מי שרואה כספים יכול להעניק גישה לכספים (שרת/עורך SQL של הבעלים מותר)
create or replace function guard_finance_flag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and NEW.finance_access and not coalesce(OLD.finance_access, false) and not is_finance() then
    raise exception 'only a finance user can grant finance access';
  end if;
  if auth.uid() is not null and NEW.expenses_access and not coalesce(OLD.expenses_access, false) and not is_finance() then
    raise exception 'only a finance user can grant expenses access';
  end if;
  if auth.uid() is not null and NEW.role not in ('admin','team','ceo') then
    NEW.finance_access := false; NEW.expenses_access := false;
  end if;
  return NEW;
end $$;
drop trigger if exists trg_guard_fin on profiles;
create trigger trg_guard_fin before update on profiles for each row execute function guard_finance_flag();


-- מתן/הסרת גישה לכספים: רק מי שרואה כספים (אמתי/אבי), או הסרה עצמית
create or replace function set_finance_access(target uuid, on_off boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  if on_off and not is_finance() then raise exception 'only a finance user can grant finance access'; end if;
  if not on_off and target <> auth.uid() and not is_finance() then raise exception 'not allowed'; end if;
  update profiles set finance_access = (on_off and role in ('admin','team','ceo')), expenses_access = case when on_off and role in ('admin','team','ceo') then true else expenses_access end where id = target;
end $$;

create or replace function set_expenses_access(target uuid, on_off boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  if on_off and not is_finance() then raise exception 'only a finance user can grant expenses access'; end if;
  if not on_off and target <> auth.uid() and not is_finance() then raise exception 'not allowed'; end if;
  update profiles set expenses_access = (on_off and role in ('admin','team','ceo')) where id = target;
end $$;

-- הפעלה/כיבוי של חובת אימות דו-שלבי לכספים (רק מי שרואה כספים)
create or replace function set_fin_mfa(on_off boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_finance() then raise exception 'not allowed'; end if;
  insert into app_settings(key, value) values ('fin_mfa', case when on_off then 'on' else 'off' end)
  on conflict (key) do update set value = excluded.value;
  insert into audit_log(uid, action, tbl, detail, sensitive) values (auth.uid(), 'fin_mfa', 'app_settings', jsonb_build_object('on', on_off), false);
end $$;

create or replace function fin_mfa_state() returns text
language sql security definer stable set search_path = public as $$ select coalesce((select value from app_settings where key = 'fin_mfa'), 'off') $$;

-- ===== יומן פעולות =====
create table if not exists audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  uid uuid,
  action text not null,
  tbl text,
  row_id text,
  detail jsonb,
  sensitive boolean not null default false
);
create index if not exists audit_log_at on audit_log (at desc);
alter table audit_log enable row level security;
drop policy if exists "audit read" on audit_log;
create policy "audit read" on audit_log for select using (
  is_finance() or (not sensitive and exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')));
revoke insert, update, delete, truncate on audit_log from anon, authenticated;

create or replace function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jsonb; o jsonb; sens boolean := coalesce(TG_ARGV[0] = 'sens', false); d jsonb;
begin
  if TG_OP = 'DELETE' then j := to_jsonb(OLD); else j := to_jsonb(NEW); end if;
  if TG_TABLE_NAME = 'profiles' then
    if TG_OP = 'UPDATE' and OLD.role is not distinct from NEW.role and OLD.finance_access is not distinct from NEW.finance_access and OLD.expenses_access is not distinct from NEW.expenses_access then return NEW; end if;
    d := jsonb_build_object('role_old', case when TG_OP='UPDATE' then OLD.role end, 'role_new', case when TG_OP<>'DELETE' then NEW.role end,
                            'fin_old', case when TG_OP='UPDATE' then OLD.finance_access end, 'fin_new', case when TG_OP<>'DELETE' then NEW.finance_access end,
                            'exp_old', case when TG_OP='UPDATE' then OLD.expenses_access end, 'exp_new', case when TG_OP<>'DELETE' then NEW.expenses_access end);
  elsif sens then
    d := jsonb_build_object('old', case when TG_OP<>'INSERT' then to_jsonb(OLD) end, 'new', case when TG_OP<>'DELETE' then to_jsonb(NEW) end);
  else
    d := jsonb_build_object('name', coalesce(j->>'name', j->>'title', j->>'email'));
  end if;
  insert into audit_log(uid, action, tbl, row_id, detail, sensitive) values (auth.uid(), lower(TG_OP), TG_TABLE_NAME, j->>'id', d, sens);
  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end $$;

drop trigger if exists trg_audit_exp on expenses;
create trigger trg_audit_exp after insert or update or delete on expenses for each row execute function audit_row('sens');
drop trigger if exists trg_audit_pay on payments;
create trigger trg_audit_pay after insert or update or delete on payments for each row execute function audit_row('sens');
drop trigger if exists trg_audit_fin on fin_values;
-- fin_values אין לה id בודד; מתועדת דרך audit_fin
create or replace function audit_fin() returns trigger
language plpgsql security definer set search_path = public as $$
declare r fin_values;
begin
  if TG_OP = 'DELETE' then r := OLD; else r := NEW; end if;
  insert into audit_log(uid, action, tbl, row_id, detail, sensitive)
  values (auth.uid(), lower(TG_OP), 'fin_values', r.row_id::text,
          jsonb_build_object('tbl', r.tbl, 'col', r.col, 'old', case when TG_OP <> 'INSERT' then OLD.val end, 'new', case when TG_OP <> 'DELETE' then NEW.val end), true);
  return r;
end $$;
create trigger trg_audit_fin after insert or update or delete on fin_values for each row execute function audit_fin();
drop trigger if exists trg_audit_prof on profiles;
create trigger trg_audit_prof after update or delete on profiles for each row execute function audit_row();
drop trigger if exists trg_audit_proj_del on projects;
create trigger trg_audit_proj_del after delete on projects for each row execute function audit_row();
drop trigger if exists trg_audit_cp on client_projects;
create trigger trg_audit_cp after insert or delete on client_projects for each row execute function audit_row();
drop trigger if exists trg_audit_wa on worker_access;
create trigger trg_audit_wa after insert or delete on worker_access for each row execute function audit_row();
drop trigger if exists trg_audit_team on team_members;
create trigger trg_audit_team after delete on team_members for each row execute function audit_row();

-- כניסה ומכשירים: האפליקציה קוראת לפונקציה אחרי כניסה. מכשיר חדש => התראה לבעלי הכספים והאדמינים
create table if not exists known_devices (uid uuid not null, dev text not null, first_at timestamptz default now(), primary key (uid, dev));
alter table known_devices enable row level security;

create or replace function log_event(kind text, dev text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n int := 0; isnew boolean := false; who text; r record;
begin
  if me is null then return; end if;
  if kind not in ('login','mfa_enrolled','mfa_failed','export') then return; end if;
  insert into audit_log(uid, action, tbl, detail, sensitive) values (me, kind, 'auth', jsonb_build_object('dev', left(coalesce(dev,''), 80)), false);
  if kind = 'login' and dev is not null and length(dev) > 3 then
    insert into known_devices(uid, dev) values (me, left(dev, 120)) on conflict do nothing;
    get diagnostics n = row_count; isnew := n > 0;
    if isnew and (select count(*) from known_devices where uid = me) > 1 then
      select coalesce(name, email, 'משתמש') into who from profiles where id = me;
      for r in select id from profiles where role = 'admin' or finance_access loop
        insert into reminders(user_id, ref, title, body, remind_at)
        values (r.id, 'sec:' || me || ':' || extract(epoch from now())::bigint, 'כניסה ממכשיר חדש', who, now());
      end loop;
    end if;
  end if;
end $$;

revoke execute on function staff_change_requests_no_price() from public, anon;
grant execute on function staff_change_requests_no_price() to authenticated;
revoke execute on function set_expenses_access(uuid, boolean), set_finance_access(uuid, boolean), set_fin_mfa(boolean), fin_mfa_state(), log_event(text, text) from public, anon;
grant execute on function is_finance(), is_expenses() to anon;
grant execute on function is_finance(), is_expenses(), set_expenses_access(uuid, boolean), set_finance_access(uuid, boolean), set_fin_mfa(boolean), fin_mfa_state(), log_event(text, text) to authenticated;
revoke execute on function divert_fin(), cleanup_fin(), guard_finance_flag(), audit_row(), audit_fin() from public, anon, authenticated;

-- ===================== part35_google_tokens.sql (20.12.26) =====================
-- חיבור קבוע ליומן גוגל. טבלה חדשה בלבד, לא נוגע בנתונים קיימים. בטוח להרצה חוזרת.
-- רק פונקציית השרת gcal-auth ניגשת אליה. אין שום גישה מהאפליקציה, גם לא לאדמין.
create table if not exists google_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);
alter table google_tokens enable row level security;
revoke all on google_tokens from public, anon, authenticated;
grant select, insert, update, delete on google_tokens to service_role;

-- ===================== backup_before_v62.sql (20.12.26) =====================
-- גיבוי חד-פעמי לפני גרסה 62: עותק של כל טבלאות public, ההרשאות (policies) וקוד הפונקציות,
-- בסכמה backup_v61 בתוך אותו מסד נתונים. רץ פעם אחת בלבד (אם הסכמה קיימת, לא נוגע).
-- אין גישה לאף משתמש באפליקציה. שחזור: supabase/restore_from_backup_v61.sql
do $$ declare t record; begin
  if exists (select 1 from pg_namespace where nspname = 'backup_v61') then return; end if;
  create schema backup_v61;
  revoke all on schema backup_v61 from public, anon, authenticated;
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('create table backup_v61.%I as table public.%I', t.tablename, t.tablename);
  end loop;
  create table backup_v61._policies as select * from pg_policies where schemaname in ('public','storage');
  create table backup_v61._functions as
    select p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f';
  create table backup_v61._counts as select 'x'::text as tbl, 0::bigint as n limit 0;
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('insert into backup_v61._counts select %L, count(*) from public.%I', t.tablename, t.tablename);
  end loop;
  create table backup_v61._taken_at as select now() as at;
  revoke all on all tables in schema backup_v61 from public, anon, authenticated;
end $$;
-- בלי גיבוי שלם, שום דבר אחרי השורה הזו לא רץ
do $$ declare c record; m bigint; begin
  if not exists (select 1 from backup_v61._taken_at) then raise exception 'backup_v61 missing'; end if;
  for c in select * from backup_v61._counts loop
    execute format('select count(*) from backup_v61.%I', c.tbl) into m;
    if m <> c.n then raise exception 'backup_v61.% incomplete', c.tbl; end if;
  end loop;
end $$;

-- ===================== part36_client_areas.sql =====================
-- אזור לקוח ואזור אדריכלית נפרדים, נראות בשרת, ואבטחת קבצים/ספקים.
-- החלטות אמתי, 20 בדצמבר 2026:
--   1) הלקוח רואה שלבים והשבוע הקרוב, לא גאנט מלא.
--   2) האדריכלית רואה רק תוכניות עבודה, לא מסמכים מסחריים ולא כסף.
--   3) שיחת תיאום משותפת ללקוח, לאדריכלית ולצוות בתוך שני האזורים.
--      הודעות כספיות/רגישות פרטיות ללקוח מול הצוות, רגישות לאדריכלית
--      מול הצוות, והערות פנימיות לצוות בלבד.
--   4) הכול פרטי כברירת מחדל; פרסום מפורש פר־פריט על ידי צוות.
--
-- מבוסס על part32_client_visibility_security של אמיתי ושירה. להריץ רק אחרי גיבוי שנבדק. בטוח להרצה חוזרת.
-- שימו לב: שורות גאנט/תוכניות קיימות לא מתפרסמות אוטומטית. אחרי ההרצה צוות
-- צריך לסמן במפורש מה גלוי ללקוח ומה גלוי לאדריכלית.


-- ---------------------------------------------------------------------------
-- 1) שדות פרסום וערוץ הודעות
-- ---------------------------------------------------------------------------
alter table sched_rows add column if not exists client_visible boolean not null default false;
alter table plans add column if not exists architect_visible boolean not null default false;
alter table messages add column if not exists audience text not null default 'shared';
alter table messages add column if not exists sender_role text;

do $$ begin
  alter table messages add constraint messages_audience_check
    check (audience in ('shared','client','architect','internal'));
exception when duplicate_object then null;
end $$;

-- הודעות היסטוריות נכתבו בערוץ הפרויקט המשותף היחיד שהיה קיים.
update messages set audience = 'shared' where audience is null or audience = '';

create index if not exists messages_project_audience_created
  on messages(project_id, audience, created_at);
create index if not exists sched_rows_project_client_visible
  on sched_rows(project_id, client_visible);
create index if not exists plans_project_architect_visible
  on plans(project_id, architect_visible);

-- תפקיד השולח נקבע בשרת, לא על ידי הדפדפן.
create or replace function set_message_sender_role() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  new.sender := coalesce(new.sender, auth.uid());
  select role into new.sender_role from profiles where id = new.sender;
  return new;
end $$;
revoke execute on function public.set_message_sender_role() from public, anon, authenticated;
drop trigger if exists messages_sender_role on messages;
create trigger messages_sender_role before insert on messages
  for each row execute function set_message_sender_role();

-- ---------------------------------------------------------------------------
-- 2) פונקציות עזר: לא פתוחות ל־anon
-- ---------------------------------------------------------------------------
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_accountant() from public, anon;
revoke execute on function public.my_client_project(uuid) from public, anon;
revoke execute on function public.my_role() from public, anon;
revoke execute on function public.client_file(text) from public, anon;
revoke execute on function public.is_task_photo(text) from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_accountant() to authenticated;
grant execute on function public.my_client_project(uuid) to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.client_file(text) to authenticated;
grant execute on function public.is_task_photo(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) RPC בטוח לפרויקט: בלי תקציב ובלי טלפונים
--    RLS מסנן שורות, לא עמודות. לכן לקוח/אדריכלית לא קוראים projects ישירות.
-- ---------------------------------------------------------------------------
drop function if exists client_projects_safe();
create or replace function client_projects_safe()
returns table(
  id uuid, name text, address text, status text,
  sched_start date, sched_weeks int, sched_goal text, created_at timestamptz
)
language sql security definer stable set search_path = public as
$$ select p.id, p.name, p.address, p.status,
          p.sched_start, p.sched_weeks, p.sched_goal, p.created_at
   from projects p
   where my_role() in ('client','architect')
     and my_client_project(p.id) $$;
revoke execute on function public.client_projects_safe() from public, anon;
grant execute on function public.client_projects_safe() to authenticated;

-- משימות: לקוח רואה רק משימות שפורסמו במפורש, ורק שדות בטוחים.
-- אדריכלית לא מקבלת משימות פנימיות בכלל; פריטי האחריות שלה ב־resp_items.
create or replace function client_tasks_safe()
returns table(
  id uuid, project_id uuid, title text, due date, due_time text,
  status text, kind text, client_visible boolean, created_at timestamptz
)
language sql security definer stable set search_path = public as
$$ select t.id, t.project_id, t.title, t.due, t.due_time,
          t.status, t.kind, t.client_visible, t.created_at
   from tasks t
   where my_role() = 'client'
     and t.client_visible
     and my_client_project(t.project_id) $$;
revoke execute on function public.client_tasks_safe() from public, anon;
grant execute on function public.client_tasks_safe() to authenticated;

-- גאנט ללקוח/אדריכלית: רק שורות שפורסמו, בלי הערה פנימית ובלי אחראי,
-- ויעדים רק לשבוע הנוכחי ולשבוע הבא. כך לא נחשף גאנט מלא ב־API.
create or replace function client_sched_safe()
returns table(
  id uuid, project_id uuid, section text, title text, targets jsonb,
  actual int, done boolean, urgent boolean, milestone boolean,
  sort int, client_visible boolean, created_at timestamptz, updated_at timestamptz
)
language sql security definer stable set search_path = public as
$$ with assigned as (
     select p.id, p.sched_start, p.sched_weeks,
            case when p.sched_start is null then 1
                 else greatest(1, least(coalesce(p.sched_weeks, 1),
                      floor((current_date - p.sched_start) / 7)::int + 1))
            end as cw
     from projects p
     where my_role() in ('client','architect') and my_client_project(p.id)
   )
   select r.id, r.project_id, r.section, r.title,
          jsonb_strip_nulls(jsonb_build_object(
            a.cw::text, r.targets -> a.cw::text,
            (a.cw + 1)::text, r.targets -> (a.cw + 1)::text)),
          r.actual, r.done, r.urgent, r.milestone,
          r.sort, r.client_visible, r.created_at, r.updated_at
   from sched_rows r
   join assigned a on a.id = r.project_id
   where r.client_visible $$;
revoke execute on function public.client_sched_safe() from public, anon;
grant execute on function public.client_sched_safe() to authenticated;

-- ספקי הלקוח: רק שם/תחום/טלפון של ספק שהלקוח הוסיף לפרויקט שלו.
-- בלי הערות ואנשי קשר של ספקי החברה. אדריכלית לא מקבלת ספקים.
create or replace function client_suppliers_safe()
returns table(id uuid, name text, field text, phone text, created_at timestamptz)
language sql security definer stable set search_path = public as
$$ select distinct s.id, s.name, s.field, s.phone, s.created_at
   from suppliers s
   join project_suppliers ps on ps.supplier_id = s.id and ps.client_added
   where my_role() = 'client' and my_client_project(ps.project_id) $$;
revoke execute on function public.client_suppliers_safe() from public, anon;
grant execute on function public.client_suppliers_safe() to authenticated;

-- ---------------------------------------------------------------------------
-- 4) סגירת קריאה ישירה של לקוח/אדריכלית לטבלאות רגישות
--    מדיניות צוות ורואה חשבון נשארות. הלקוח/אדריכלית עוברים ל־RPC למעלה.
-- ---------------------------------------------------------------------------
drop policy if exists "client sees project" on projects;
drop policy if exists "client sees tasks" on tasks;
drop policy if exists "client sees sched" on sched_rows;
drop policy if exists "client sees own suppliers" on suppliers;

-- שיוך ספק לפרויקט: לקוח בלבד, ורק ספק שהוא הוסיף. לא לאדריכלית.
drop policy if exists "client sees own psup" on project_suppliers;
create policy "client sees own psup" on project_suppliers for select using (
  my_role() = 'client' and my_client_project(project_id) and client_added);

-- תיעוד/תמונות: לקוח רק מה שפורסם לו. אדריכלית רק מה שפורסם במפורש,
-- לא כל התיעוד של הפרויקט.
drop policy if exists "client sees docs" on docs;
create policy "client sees docs" on docs for select using (
  my_client_project(project_id) and client_visible
  and my_role() in ('client','architect'));

-- תוכניות ומסמכים:
--   לקוח: רק פריט שפורסם לו במפורש, כולל מסמך מסחרי אם צוות פרסם אותו.
--   אדריכלית: רק תוכניות עבודה (תוכנית/היתר) שפורסמו לה או שהיא העלתה.
--   חוזה, הצעת מחיר, מפרט ומסמך אחר לא נגישים לאדריכלית.
drop policy if exists "client sees plans" on plans;
create policy "client sees plans" on plans for select using (
  my_client_project(project_id) and (
    (my_role() = 'client' and client_visible)
    or (my_role() = 'architect'
        and coalesce(kind, 'תוכנית') in ('תוכנית','היתר')
        and (architect_visible or uploaded_by = auth.uid()))
  ));

-- אדריכלית מעלה רק תוכנית עבודה, רק בשמה, ורק לתיקייה שלה.
drop policy if exists "architect adds plans" on plans;
create policy "architect adds plans" on plans for insert with check (
  my_client_project(project_id)
  and my_role() = 'architect'
  and coalesce(kind, 'תוכנית') in ('תוכנית','היתר')
  and uploaded_by = auth.uid()
  and file_path like 'plans/' || auth.uid()::text || '/%'
  and coalesce(client_visible, false) = false
  and coalesce(architect_visible, false) = true);

-- קבצים ב־storage חייבים להתאים לאותה נראות בדיוק.
create or replace function client_file(n text) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (
     select 1 from docs d
     where d.photo = n and my_client_project(d.project_id)
       and d.client_visible and my_role() in ('client','architect'))
   or exists (
     select 1 from plans p
     where p.file_path = n and my_client_project(p.project_id) and (
       (my_role() = 'client' and p.client_visible)
       or (my_role() = 'architect'
           and coalesce(p.kind, 'תוכנית') in ('תוכנית','היתר')
           and (p.architect_visible or p.uploaded_by = auth.uid()))
     )) $$;
revoke execute on function public.client_file(text) from public, anon;
grant execute on function public.client_file(text) to authenticated;

drop policy if exists "client files" on storage.objects;
create policy "client files" on storage.objects for select using (
  bucket_id = 'photos' and client_file(name));
drop policy if exists "architect uploads" on storage.objects;
create policy "architect uploads" on storage.objects for insert with check (
  bucket_id = 'photos' and my_role() = 'architect'
  and name like 'plans/' || auth.uid()::text || '/%');

-- ---------------------------------------------------------------------------
-- 5) הודעות: שיחת תיאום משותפת + ערוצים פרטיים
--    shared    = לקוח + אדריכלית + צוות (תיאום בלבד, בלי כסף)
--    client    = לקוח + צוות (כסף/רגיש)
--    architect = אדריכלית + צוות (רגיש)
--    internal  = צוות בלבד (הערות פנימיות)
-- ---------------------------------------------------------------------------
drop policy if exists "client reads messages" on messages;
create policy "client reads messages" on messages for select using (
  my_client_project(project_id) and (
    (my_role() = 'client' and audience in ('shared','client'))
    or (my_role() = 'architect' and audience in ('shared','architect'))
  ));

drop policy if exists "client sends messages" on messages;
create policy "client sends messages" on messages for insert with check (
  my_client_project(project_id) and sender = auth.uid() and (
    (my_role() = 'client' and audience in ('shared','client'))
    or (my_role() = 'architect' and audience in ('shared','architect'))
  ));

-- ---------------------------------------------------------------------------
-- 6) ספק שהלקוח מוסיף: בלי דה־דופ מול ספקי החברה
--    שימוש חוזר רק אם אותו ספק כבר שויך כספק־לקוח לאותו פרויקט.
-- ---------------------------------------------------------------------------
create or replace function client_add_supplier(pid uuid, sname text, sfield text, sphone text)
returns uuid
language plpgsql security definer set search_path = public as
$$ declare sid uuid; digits text := regexp_replace(coalesce(sphone,''), '\D', '', 'g'); begin
  if not my_client_project(pid) or my_role() <> 'client' or coalesce(trim(sname),'') = '' then
    return null;
  end if;
  if length(digits) >= 9 then
    select s.id into sid
    from suppliers s
    join project_suppliers ps
      on ps.supplier_id = s.id and ps.project_id = pid and ps.client_added
    where right(regexp_replace(coalesce(s.phone,''), '\D', '', 'g'), 9) = right(digits, 9)
    limit 1;
  end if;
  if sid is null then
    insert into suppliers (name, field, phone, notes)
    values (trim(sname), nullif(trim(sfield),''), nullif(trim(sphone),''), 'נוסף ע״י הלקוח')
    returning id into sid;
  end if;
  insert into project_suppliers (project_id, supplier_id, client_added)
  values (pid, sid, true)
  on conflict (project_id, supplier_id) do update set client_added = true;
  perform notify_staff('הלקוח הוסיף ספק',
    trim(sname) || coalesce(' · ' || nullif(trim(sfield),''), '') ||
    ' · ' || (select name from projects where id = pid),
    'csup:' || sid || ':' || extract(epoch from now())::bigint);
  return sid;
end $$;
revoke execute on function public.client_add_supplier(uuid, text, text, text) from public, anon;
grant execute on function public.client_add_supplier(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7) רואה חשבון: קבלות בלבד ב־storage, לא כל הדלי
-- ---------------------------------------------------------------------------
create or replace function is_expense_photo(n text) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'accountant')
      and exists (select 1 from expenses e where e.photo = n) $$;
revoke execute on function public.is_expense_photo(text) from public, anon;
grant execute on function public.is_expense_photo(text) to authenticated;
drop policy if exists "accountant photos" on storage.objects;
create policy "accountant photos" on storage.objects for select using (
  bucket_id = 'photos' and is_expense_photo(name));

-- התראות צוות כוללות גם מנכ״ל.
create or replace function notify_staff(t text, b text, r text) returns void
language sql security definer set search_path = public as
$$ insert into reminders (user_id, ref, title, body, remind_at)
   select id, r, t, b, now() from profiles where role in ('admin','team','ceo') $$;
revoke execute on function public.notify_staff(text, text, text) from public, anon, authenticated;


-- אחרי ההרצה, צוות צריך לפרסם במפורש:
--   * sched_rows.client_visible לשורות השלב שהלקוח/אדריכלית צריכים לראות.
--   * plans.architect_visible לתוכניות עבודה קיימות שהאדריכלית צריכה.
--   * docs/plans.client_visible נשאר כפי שהוא; לא נעשה פרסום אוטומטי.
-- לא להריץ UPDATE גורף בלי בדיקה פר־פרויקט.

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


-- ===================== part38_payment_schedule.sql =====================
-- לוח תשלומים מקושר לגאנט. מבוסס על part34 של אמיתי ושירה.
-- כספים רק למי שיש לו כספים מלאים (is_finance, כולל חובת אימות דו-שלבי אם הופעלה). להריץ אחרי part37. בטוח להרצה חוזרת.

alter table payments add column if not exists sort int not null default 0;
alter table payments add column if not exists stage_id uuid references sched_rows(id) on delete set null;
alter table payments add column if not exists change_request_id uuid references change_requests(id) on delete set null;
alter table payments add column if not exists trigger_kind text not null default 'manual'
  check (trigger_kind in ('date','stage_done','approval','contract','handover','manual'));
alter table payments add column if not exists approval_required text
  check (approval_required is null or approval_required in ('moshe','amitai','avi','client','inspector','staff'));
alter table payments add column if not exists pct_of_contract numeric
  check (pct_of_contract is null or (pct_of_contract >= 0 and pct_of_contract <= 100));
alter table payments add column if not exists vat_included boolean;
alter table payments add column if not exists vat_rate numeric
  check (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100));
alter table payments add column if not exists due_days_after_trigger int
  check (due_days_after_trigger is null or due_days_after_trigger >= 0);
alter table payments add column if not exists status text not null default 'future'
  check (status in ('future','ready_to_request','sent_to_client','approved','partially_paid','paid','overdue','cancelled'));
alter table payments add column if not exists amount_paid numeric not null default 0 check (amount_paid >= 0);
alter table payments add column if not exists requested_at timestamptz;
alter table payments add column if not exists requested_by uuid references profiles(id);
alter table payments add column if not exists approved_at timestamptz;
alter table payments add column if not exists approved_by uuid references profiles(id);
alter table payments add column if not exists client_approved_at timestamptz;
alter table payments add column if not exists client_approved_by uuid references profiles(id);
alter table payments add column if not exists external_ref text;
alter table payments add column if not exists sync_status text not null default 'not_connected'
  check (sync_status in ('not_connected','pending','synced','conflict'));
alter table payments add column if not exists synced_at timestamptz;
alter table payments add column if not exists client_visible boolean not null default false;
alter table payments add column if not exists note_internal text;
alter table payments add column if not exists note_client text;
alter table payments add column if not exists updated_at timestamptz not null default now();

alter table change_requests add column if not exists vat_included boolean;
alter table change_requests add column if not exists vat_rate numeric
  check (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100));
alter table change_requests add column if not exists payment_due_days int
  check (payment_due_days is null or payment_due_days >= 0);
alter table change_requests add column if not exists approved_price numeric;
alter table change_requests add column if not exists approved_body text;
alter table change_requests add column if not exists approval_text text;
alter table change_requests add column if not exists client_approved_at timestamptz;
alter table change_requests add column if not exists client_approved_by uuid references profiles(id);

update payments
set status = 'paid',
    amount_paid = case when amount_paid = 0 and amount is not null then amount else amount_paid end
where paid is true and status = 'future';

create unique index if not exists payments_external_ref_unique
  on payments(external_ref) where external_ref is not null;
create unique index if not exists payments_change_request_unique
  on payments(change_request_id) where change_request_id is not null;
create index if not exists payments_project_status_due on payments(project_id, status, due);
create index if not exists payments_stage on payments(stage_id);
create index if not exists payments_sync_status on payments(sync_status)
  where sync_status in ('pending','conflict');

create table if not exists payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  event_kind text not null check (event_kind in (
    'created','ready','request_sent','client_approved','partial_payment','paid',
    'overdue','amount_changed','sync_conflict','sync_resolved','cancelled'
  )),
  old_status text,
  new_status text,
  amount numeric,
  actor_id uuid references profiles(id),
  source text not null default 'app'
    check (source in ('app','finance_import','finance_api','manual_reconciliation')),
  external_ref text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists payment_events_payment_created on payment_events(payment_id, created_at desc);
create index if not exists payment_events_project_created on payment_events(project_id, created_at desc);

alter table payments enable row level security;
alter table payment_events enable row level security;
alter table change_requests enable row level security;

-- כספים: רק כספים מלאים ולקוח על שורות שפורסמו לו.
-- מוישי, צוות אחר, אבו יאסר, אדריכלית ורו״ח לא מקבלים שורות payments ב־API.
drop policy if exists "staff all" on payments;
drop policy if exists "finance all" on payments;
create policy "finance all" on payments for all
  using (is_finance()) with check (is_finance());
drop policy if exists "client sees payments" on payments;
create policy "client sees payments" on payments for select
  using (my_client_project(project_id) and my_role() = 'client' and client_visible);

drop policy if exists "staff all" on payment_events;
drop policy if exists "finance all" on payment_events;
create policy "finance all" on payment_events for all
  using (is_finance()) with check (is_finance());

-- בקשות שינוי כוללות מחיר: רק כספים ולקוח בעל הפרויקט.
-- מוישי מקבל תצוגה בלי מחיר דרך RPC למטה. אבו יאסר/אדריכלית: כלום.
drop policy if exists "staff all" on change_requests;
drop policy if exists "finance all" on change_requests;
create policy "finance all" on change_requests for all
  using (is_finance()) with check (is_finance());
drop policy if exists "client sees changes" on change_requests;
create policy "client sees changes" on change_requests for select
  using (my_client_project(project_id) and my_role() = 'client');
drop policy if exists "client adds change" on change_requests;
create policy "client adds change" on change_requests for insert
  with check (my_client_project(project_id) and my_role() = 'client' and user_id = auth.uid());

-- מוישי: אבן דרך שמפעילה תשלום, בלי סכום/יתרה/סטטוס/מועד תשלום.
create or replace function payment_milestones_for_staff(pid uuid)
returns table(stage_id uuid, stage_title text, milestone_done boolean, awaiting_finance boolean)
language sql security definer stable set search_path = public as
$$ select r.id, r.title,
          (sp.pct >= 100) as milestone_done,
          (sp.pct >= 100 and exists (
            select 1 from payments p where p.stage_id = r.id and p.status = 'ready_to_request'
          )) as awaiting_finance
   from sched_rows r
   cross join lateral stage_progress(r.id) sp
   where r.project_id = pid and is_staff()
     and (r.payment_trigger or exists (select 1 from payments p where p.stage_id = r.id))
   order by r.sort, r.created_at $$;
grant execute on function payment_milestones_for_staff(uuid) to authenticated;

-- שלב מאושר/הושלם הופך תשלום ל״מוכן לבקשה״. שליחה ללקוח רק באישור אמתי/אבי בממשק.
create or replace function payment_ready_from_stage() returns trigger
language plpgsql security definer set search_path = public as
$$ declare p payments; begin
  if new.payment_trigger and (new.status = 'done' or coalesce(new.actual,0) >= 100
     or coalesce(new.manual_pct,0) >= 100) then
    for p in select * from payments
             where stage_id = new.id and status = 'future' and trigger_kind in ('stage_done','approval')
    loop
      update payments set status = 'ready_to_request',
        approved_at = coalesce(approved_at, now()),
        approved_by = coalesce(approved_by, auth.uid()),
        due = coalesce(due, current_date + coalesce(due_days_after_trigger,0)),
        updated_at = now()
      where id = p.id;
      insert into payment_events (payment_id, project_id, event_kind, old_status, new_status, amount, actor_id, note)
      values (p.id, p.project_id, 'ready', 'future', 'ready_to_request', p.amount, auth.uid(),
              'אבן דרך הושלמה: ' || new.title);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists sched_rows_payment_ready on sched_rows;
create trigger sched_rows_payment_ready
  after insert or update of status, actual, manual_pct, payment_trigger on sched_rows
  for each row execute function payment_ready_from_stage();

-- אירועי תשלום אוטומטיים לשינויי סטטוס/סכום/סנכרון.
create or replace function payment_event_log() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  if tg_op = 'INSERT' then
    insert into payment_events (payment_id, project_id, event_kind, new_status, amount, actor_id, external_ref)
    values (new.id, new.project_id, 'created', new.status, new.amount, auth.uid(), new.external_ref);
  elsif old.status is distinct from new.status or old.amount is distinct from new.amount
        or old.amount_paid is distinct from new.amount_paid or old.sync_status is distinct from new.sync_status then
    insert into payment_events (payment_id, project_id, event_kind, old_status, new_status, amount, actor_id, external_ref)
    values (new.id, new.project_id,
      case when new.sync_status = 'conflict' then 'sync_conflict'
           when old.sync_status = 'conflict' and new.sync_status = 'synced' then 'sync_resolved'
           when old.amount is distinct from new.amount then 'amount_changed'
           when new.status = 'ready_to_request' then 'ready'
           when new.status = 'sent_to_client' then 'request_sent'
           when new.status = 'partially_paid' then 'partial_payment'
           when new.status = 'paid' then 'paid'
           when new.status = 'cancelled' then 'cancelled'
           else 'client_approved' end,
      old.status, new.status, new.amount, auth.uid(), new.external_ref);
  end if;
  return new;
end $$;
drop trigger if exists payments_event_log on payments;
create trigger payments_event_log
  after insert or update on payments
  for each row execute function payment_event_log();

-- אישור מחיר שינוי מחייב כמו חתימה: נועל מחיר/תיאור/נוסח/זמן/מאשר ויוצר שורת תשלום אחת.
create or replace function client_change_ok(cid uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as
$$ declare c change_requests; txt text; begin
  select * into c from change_requests where id = cid for update;
  if c.id is null or not my_client_project(c.project_id) or my_role() <> 'client' then return; end if;
  if c.client_approved_at is not null then return; end if; -- אישור נעול, לא דורסים
  if not ok then
    update change_requests set client_ok = false, status = 'נדחה' where id = cid;
    return;
  end if;
  if c.price is null then return; end if;
  txt := 'אני מאשר/ת את השינוי ואת המחיר ' || c.price || ' ₪' ||
         case when c.vat_included then ' כולל מע״מ' else ' לפני מע״מ' end ||
         '. ידוע לי שהאישור מחייב כמו חתימה וייווצר תשלום בלוח התשלומים.';
  update change_requests set
    client_ok = true, status = 'אושר',
    approved_price = c.price, approved_body = c.body, approval_text = txt,
    client_approved_at = now(), client_approved_by = auth.uid()
  where id = cid;
  insert into payments (
    project_id, title, amount, due, paid, note, stage_id, change_request_id,
    trigger_kind, approval_required, vat_included, vat_rate, due_days_after_trigger,
    status, amount_paid, client_visible, note_client, external_ref, sync_status, sort
  ) values (
    c.project_id, 'שינוי מאושר: ' || left(c.body,120), c.price,
    current_date + coalesce(c.payment_due_days,0), false, c.reply, null, c.id,
    'approval', 'client', c.vat_included, c.vat_rate, c.payment_due_days,
    'ready_to_request', 0, true, 'אושר על ידך באפליקציה', 'change:' || c.id, 'pending',
    coalesce((select max(sort)+1 from payments where project_id = c.project_id),0)
  ) on conflict (change_request_id) where change_request_id is not null do nothing;
  insert into reminders (user_id, ref, title, body, remind_at)
  select id, 'chg-approved:' || cid || ':' || extract(epoch from now())::bigint,
         'הלקוח אישר שינוי במחיר מחייב',
         c.body || ' · ' || (select name from projects where id = c.project_id), now()
  from profiles where finance_access and role in ('admin','team','ceo');
end $$;
grant execute on function client_change_ok(uuid, boolean) to authenticated;

revoke execute on function client_change_ok(uuid, boolean) from public, anon;

-- אחרי אישור הלקוח אי אפשר לשנות מחיר, תיאור או פרטי אישור. שינוי דורש בקשה חדשה.
create or replace function lock_approved_change() returns trigger
language plpgsql set search_path = public as
$$ begin
  if old.client_approved_at is not null and (
    new.price is distinct from old.price or new.body is distinct from old.body or new.vat_included is distinct from old.vat_included
    or new.client_ok is distinct from old.client_ok or new.approved_price is distinct from old.approved_price or new.approved_body is distinct from old.approved_body
    or new.approval_text is distinct from old.approval_text or new.client_approved_at is distinct from old.client_approved_at or new.client_approved_by is distinct from old.client_approved_by) then
    raise exception 'השינוי כבר אושר על ידי הלקוח ונעול';
  end if;
  return new;
end $$;
drop trigger if exists change_requests_lock on change_requests;
create trigger change_requests_lock before update on change_requests for each row execute function lock_approved_change();

-- חיבור עתידי למערכת הכספים: אין כתיבה ואין סנכרון בקובץ הזה.
-- רק באישור ספציפי של איש הכספים, לפי סדר עדיפות:
-- 1) רישום פעם אחת באפליקציה + API/ייבוא אוטומטי עם external_ref ייחודי.
-- 2) ייצוא שבועי CSV/Excel לייבוא, עם תצוגת חדש/עודכן/כפול/סתירה.
-- 3) הזנה כפולה מבוקרת עם התאמה שבועית, רק כמוצא אחרון.
-- סתירה: sync_status='conflict', לא שולחים ללקוח עד הכרעת אמתי/אבי.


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
-- v65.1: אזור נושאים ומסך משתמשים לא הופיעו אצל אמתי (בקשה #26).
-- הסימון "שותף" ניתן ב-v65 לפי הרשאת כספים, וזה לא תפס את אמתי. כאן מסמנים לפי המייל והשם.
-- המנהל הראשי לא מסומן אף פעם (is_partner דורש תפקיד צוות או מנכ"ל).
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'v651_partner_fix') then
    update profiles p set partner = true
     where p.role in ('team','ceo') and not p.partner and (
           p.id in (select u.id from auth.users u where lower(u.email) = 'as33900@gmail.com')
        or trim(coalesce(p.name,'')) in ('אמתי','אבי')
        or p.role = 'ceo');
    insert into sec_migrations(key) values ('v651_partner_fix');
  end if;
end $$;
-- v67: המנהל הראשי מסמן "שותף" (אבי ואמתי) בעצמו במסך משתמשים. אי אפשר לסמן את עצמך.
create or replace function guard_owner_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare me text;
begin
  if auth.uid() is null then return coalesce(NEW, OLD); end if;
  select role into me from profiles where id = auth.uid();
  if TG_OP = 'DELETE' then
    if OLD.role = 'admin' then raise exception 'אי אפשר למחוק את המנהל הראשי'; end if;
    return OLD;
  end if;
  if OLD.role = 'admin' and OLD.id <> auth.uid() then raise exception 'אי אפשר לשנות את המנהל הראשי'; end if;
  if NEW.role = 'admin' and OLD.role <> 'admin' and coalesce(me,'') <> 'admin' then raise exception 'רק המנהל הראשי יכול למנות מנהל ראשי'; end if;
  if NEW.partner is distinct from OLD.partner then
    if coalesce(me,'') <> 'admin' then raise exception 'רק המנהל הראשי מסמן שותף'; end if;
    if NEW.id = auth.uid() then raise exception 'אי אפשר לסמן את עצמך כשותף'; end if;
    if NEW.partner and NEW.role not in ('team','ceo') then raise exception 'שותף חייב להיות צוות או מנכ״ל'; end if;
  end if;
  if NEW.id = auth.uid() and NEW.role is distinct from OLD.role and coalesce(me,'') <> 'admin' then raise exception 'אי אפשר לשנות את התפקיד של עצמך'; end if;
  return NEW;
end $$;
revoke execute on function guard_owner_row() from public, anon, authenticated;

-- ניסיון נוסף לסמן אוטומטית, עם שמות מלאים
do $$ begin
  if not exists (select 1 from sec_migrations where key = 'v67_partner_names') then
    update profiles p set partner = true
     where p.role in ('team','ceo') and not p.partner and (
           p.name ilike '%אמתי%' or p.name ilike '%אמיתי%' or p.name ilike '%amitai%' or p.name ilike '%amitay%'
        or p.name ~ '(^|\s)אבי(\s|$)' or p.name ilike 'avi %' or p.name ilike 'avi'
        or p.id in (select m.user_id from team_members m where m.user_id is not null and (m.name ilike '%אמתי%' or m.name ilike '%אמיתי%' or m.name ~ '(^|\s)אבי(\s|$)')));
    insert into sec_migrations(key) values ('v67_partner_names');
  end if;
end $$;

-- מספרים בלבד (בלי שמות) לבדיקה ביומן ההרצה
select (select count(*) from profiles where partner) as partners,
       (select count(*) from profiles where role = 'team') as team,
       (select count(*) from profiles where role = 'ceo') as ceo,
       (select count(*) from profiles where role = 'admin') as admins;
-- v71: כמה תמונות למשימה. photo נשאר = התמונה הראשונה (לבוט ולמנהל העבודה).
alter table tasks add column if not exists photos jsonb not null default '[]'::jsonb;
update tasks set photos = jsonb_build_array(photo) where photo is not null and photos = '[]'::jsonb;

create or replace function is_task_photo(n text)
returns boolean
language sql security definer stable set search_path = public as
$$ select is_worker() and (
     exists (select 1 from tasks t where (t.photo = n or t.photos ? n) and worker_project(t.project_id))
     or exists (select 1 from docs d where d.photo = n and worker_project(d.project_id))
   ) $$;
revoke execute on function is_task_photo(text) from public, anon;
grant execute on function is_task_photo(text) to authenticated;
-- v73: קבלת סחורה בהזמנות. שורות מה שאמור להגיע (לפי חדרים), סימון הגיע / לא הגיע, הערה ותמונות.
alter table orders add column if not exists source_file text;
alter table orders add column if not exists ref text;
create table if not exists order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  project_id uuid references projects on delete cascade,
  room text not null default 'כללי',
  line_no int,
  item text not null,
  qty text,
  room_note text,
  status text not null default '' check (status in ('','yes','no')),
  note text,
  photos jsonb not null default '[]'::jsonb,
  sort int not null default 0,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists order_lines_order on order_lines(order_id);
alter table order_lines enable row level security;
drop policy if exists "staff all" on order_lines;
create policy "staff all" on order_lines for all using (is_staff()) with check (is_staff());

create or replace function order_lines_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  NEW.updated_at := now(); NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
  return NEW;
end $$;
drop trigger if exists trg_order_lines_touch on order_lines;
create trigger trg_order_lines_touch before update on order_lines for each row execute function order_lines_touch();
revoke execute on function order_lines_touch() from public, anon, authenticated;
-- קישור צפייה בלבד למי שאין לו אפליקציה (ספק, מוביל). הטוקן נוצר רק כשלוחצים "שיתוף", ואפשר לבטל.
alter table orders add column if not exists share_token uuid;
create unique index if not exists orders_share_token on orders(share_token) where share_token is not null;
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
-- v77: מנהל עבודה מעלה קבלות והוצאות בפרויקט ששויך אליו (תוספת לבקשה #41). לא רואה הוצאות אחרות או כספים.
drop policy if exists "worker uploads" on storage.objects;
create policy "worker uploads" on storage.objects for insert with check (
  bucket_id = 'photos' and is_worker() and name like auth.uid()::text || '/%');

create or replace function worker_add_expense(pid uuid, vendor_name text, amt numeric, exp_date date default null, pay_method text default null, note_text text default null, photo_path text default null)
returns uuid
language plpgsql security definer set search_path = public as
$$ declare eid uuid; me text; begin
  if not worker_project(pid) then return null; end if;
  if photo_path is not null and photo_path not like auth.uid()::text || '/%' then return null; end if;
  if amt is not null and (amt < 0 or amt > 1000000) then return null; end if;
  select name into me from profiles where id = auth.uid();
  insert into expenses (project_id, vendor, amount, date, pay, note, photo)
  values (pid, left(coalesce(nullif(trim(vendor_name),''),'קבלה'),120), amt, coalesce(exp_date, current_date), left(pay_method,40),
          left(trim(coalesce(note_text,'') || case when me is not null then ' (הועלה ע״י ' || me || ')' else '' end),300), photo_path)
  returning id into eid;
  insert into reminders (user_id, ref, title, body, remind_at)
  select id, 'wexp:' || eid, 'קבלה חדשה ממנהל העבודה', coalesce(me,'') || ' · ' || coalesce(nullif(trim(vendor_name),''),'קבלה') || coalesce(' · ₪' || amt::text, '') || ' · ' || coalesce((select name from projects where id = pid),''), now()
  from profiles where role in ('admin','team','ceo') and (expenses_access or finance_access);
  return eid;
end $$;
revoke execute on function worker_add_expense(uuid, text, numeric, date, text, text, text) from public, anon;
grant execute on function worker_add_expense(uuid, text, numeric, date, text, text, text) to authenticated;
-- v80: חתימה על קבלת סחורה (מי שבדק)
alter table orders add column if not exists recv_signed_by text;
alter table orders add column if not exists recv_signed_at timestamptz;
alter table orders add column if not exists recv_signature text;
-- מק"ט לכל שורה
alter table order_lines add column if not exists sku text;
-- כל המסמכים של קבלה (לא רק הראשון), כדי לקרוא שוב בלי להעלות
alter table orders add column if not exists source_files jsonb not null default '[]'::jsonb;
-- סרטונים ותמונות כלליים לקבלת הסחורה (לא נכנסים ל-PDF)
alter table orders add column if not exists recv_media jsonb not null default '[]'::jsonb;
-- הדוח שנשלח בקישור (PDF שנוצר ברגע השליחה)
alter table orders add column if not exists recv_pdf text;
alter table orders add column if not exists recv_pdf_at timestamptz;
alter table orders add column if not exists recv_pdf_kind text;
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
-- v81: אדריכלית בשדה נפרד ממי המליץ (בקשת אמתי)
alter table leads add column if not exists architect_name text;
update leads set architect_name = source_name where architect_name is null and source = 'אדריכלית' and source_name is not null;
