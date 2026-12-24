-- v73: קבלת סחורה בהזמנות. שורות מה שאמור להגיע (לפי חדרים), סימון הגיע / לא הגיע, הערה ותמונות.
alter table orders add column if not exists source_file text;
alter table orders add column if not exists ref text;
create table if not exists order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  project_id uuid references projects on delete cascade,
  room text not null default 'כללי',
  line_no int,
  item text not null,
  qty text,
  room_note text,
  status text not null default '' check (status in ('','yes','no')),
  note text,
  photos jsonb not null default '[]'::jsonb,
  sort int not null default 0,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists order_lines_order on order_lines(order_id);
alter table order_lines enable row level security;
drop policy if exists "staff all" on order_lines;
create policy "staff all" on order_lines for all using (is_staff()) with check (is_staff());

create or replace function order_lines_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  NEW.updated_at := now(); NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
  return NEW;
end $$;
drop trigger if exists trg_order_lines_touch on order_lines;
create trigger trg_order_lines_touch before update on order_lines for each row execute function order_lines_touch();
revoke execute on function order_lines_touch() from public, anon, authenticated;
-- קישור צפייה בלבד למי שאין לו אפליקציה (ספק, מוביל). הטוקן נוצר רק כשלוחצים "שיתוף", ואפשר לבטל.
alter table orders add column if not exists share_token uuid;
create unique index if not exists orders_share_token on orders(share_token) where share_token is not null;
