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
