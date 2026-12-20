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
