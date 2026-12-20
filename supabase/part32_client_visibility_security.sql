-- ===================== part32_client_visibility_security.sql =====================
-- אזור לקוח ואזור אדריכלית נפרדים, נראות בשרת, ואבטחת קבצים/ספקים.
-- החלטות אמתי, 20 בדצמבר 2026:
--   1) הלקוח רואה שלבים והשבוע הקרוב, לא גאנט מלא.
--   2) האדריכלית רואה רק תוכניות עבודה, לא מסמכים מסחריים ולא כסף.
--   3) שיחת תיאום משותפת ללקוח, לאדריכלית ולצוות בתוך שני האזורים.
--      הודעות כספיות/רגישות פרטיות ללקוח מול הצוות, רגישות לאדריכלית
--      מול הצוות, והערות פנימיות לצוות בלבד.
--   4) הכול פרטי כברירת מחדל; פרסום מפורש פר־פריט על ידי צוות.
--
-- סדר הרצה מומלץ (קלוד/מוישי בלבד):
--   א. למזג ולפרוס קודם את patches/client-area-visibility.patch
--      (הקוד יודע לקרוא RPC בטוח, ונופל חזרה לטבלה אם part32 טרם רץ).
--   ב. לגבות/לוודא שחזור, ואז להריץ את הקובץ הזה פעם אחת ב־Supabase SQL Editor.
--   ג. להריץ את בדיקות הקבלה ב־docs/client-visibility-security.md עם חשבונות בדיקה.
-- בטוח להרצה חוזרת ככל האפשר. אין כאן מחיקת נתונים.
-- שימו לב: שורות גאנט/תוכניות קיימות לא מתפרסמות אוטומטית. אחרי ההרצה צוות
-- צריך לסמן במפורש מה גלוי ללקוח ומה גלוי לאדריכלית.

begin;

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

commit;

-- אחרי ההרצה, צוות צריך לפרסם במפורש:
--   * sched_rows.client_visible לשורות השלב שהלקוח/אדריכלית צריכים לראות.
--   * plans.architect_visible לתוכניות עבודה קיימות שהאדריכלית צריכה.
--   * docs/plans.client_visible נשאר כפי שהוא; לא נעשה פרסום אוטומטי.
-- לא להריץ UPDATE גורף בלי בדיקה פר־פרויקט.
