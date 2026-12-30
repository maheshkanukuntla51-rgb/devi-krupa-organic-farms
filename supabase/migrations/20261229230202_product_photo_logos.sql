-- Presentation only. Reuse the site's public-read and owner-only UPDATE policies.
-- Leave product rows, photo URLs, financial switches and customer data unchanged.
alter table public.settings add column product_logos_enabled boolean not null default true;
