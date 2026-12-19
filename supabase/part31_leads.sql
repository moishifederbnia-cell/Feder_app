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
