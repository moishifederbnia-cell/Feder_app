-- v80: חתימה על קבלת סחורה (מי שבדק)
alter table orders add column if not exists recv_signed_by text;
alter table orders add column if not exists recv_signed_at timestamptz;
alter table orders add column if not exists recv_signature text;
-- מק"ט לכל שורה
alter table order_lines add column if not exists sku text;
