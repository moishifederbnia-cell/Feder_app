-- נפתח רק בהוראה מפורשת של מוישי.
-- שחזור הנתונים למצב שלפני גרסה 81 (רק אם צריך!). להריץ ב-Supabase > SQL Editor, בתיאום עם Claude.
-- מחזיר את התוכן של כל טבלה שהייתה קיימת. עמודות וטבלאות חדשות של 81 נשארות ריקות, וההרשאות של 81 נשארות:
-- לחזרה מלאה צריך גם להחזיר את קוד האפליקציה לגרסה 80. Claude יבנה את זה לפי backup_v80._policies ו-_functions.
set session_replication_role = replica;  -- בלי טריגרים בזמן השחזור
do $$ declare t record; cols text; begin
  for t in select tbl from backup_v80._counts loop
    select string_agg(quote_ident(column_name), ',' order by ordinal_position) into cols
      from information_schema.columns c where c.table_schema = 'backup_v80' and c.table_name = t.tbl
      and exists (select 1 from information_schema.columns p where p.table_schema = 'public' and p.table_name = t.tbl and p.column_name = c.column_name and p.is_generated = 'NEVER');
    execute format('delete from public.%I', t.tbl);
    execute format('insert into public.%I (%s) select %s from backup_v80.%I', t.tbl, cols, cols, t.tbl);
  end loop;
end $$;
set session_replication_role = origin;
