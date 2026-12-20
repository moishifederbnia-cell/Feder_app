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
