-- PostgreSQL 17. Limit this change to the 13 existing application tables.
-- This leaves business roles, data, policies, functions, default privileges
-- and normal website read and write privileges unchanged. Safe to repeat.
revoke maintain, references, trigger, truncate on table
    public.categories, public.interest_lines, public.notifications,
    public.order_items, public.orders, public.payments, public.products,
    public.profiles, public.registrations, public.user_roles,
    public.variants, public.vehicles
from anon, authenticated restrict;

revoke maintain, references, trigger on table public.subscriptions
from anon, authenticated restrict;
