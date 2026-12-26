-- Planning metadata only; does not enable ordering or payments.
alter table public.settings add column if not exists planned_launch_date date;
