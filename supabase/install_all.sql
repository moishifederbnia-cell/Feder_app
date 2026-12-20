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
