-- v81: אדריכלית בשדה נפרד ממי המליץ (בקשת אמתי)
alter table leads add column if not exists architect_name text;
update leads set architect_name = source_name where architect_name is null and source = 'אדריכלית' and source_name is not null;
