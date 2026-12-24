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
