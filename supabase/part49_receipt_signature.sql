-- v80: חתימה על קבלת סחורה (מי שבדק)
alter table orders add column if not exists recv_signed_by text;
alter table orders add column if not exists recv_signed_at timestamptz;
alter table orders add column if not exists recv_signature text;
-- מק"ט לכל שורה
alter table order_lines add column if not exists sku text;
-- כל המסמכים של קבלה (לא רק הראשון), כדי לקרוא שוב בלי להעלות
alter table orders add column if not exists source_files jsonb not null default '[]'::jsonb;
-- סרטונים ותמונות כלליים לקבלת הסחורה (לא נכנסים ל-PDF)
alter table orders add column if not exists recv_media jsonb not null default '[]'::jsonb;
