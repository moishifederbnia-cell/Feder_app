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

