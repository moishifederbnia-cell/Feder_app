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
