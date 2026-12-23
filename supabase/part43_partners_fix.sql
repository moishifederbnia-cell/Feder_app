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
