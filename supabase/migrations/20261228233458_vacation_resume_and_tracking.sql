-- Existing vacation pauses and credited skips remain available. Early return is optional.
alter table public.settings add column vacation_resume_enabled boolean not null default false;

create table public.plan_resumes(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 subscription_id uuid not null references public.subscriptions(id),
 restored_days integer[] not null,
 credit_reversed numeric(12,2) not null check(credit_reversed>=0),
 created_at timestamptz not null default clock_timestamp()
);
create index plan_resumes_user on public.plan_resumes(user_id,created_at desc);
create index plan_resumes_plan on public.plan_resumes(subscription_id);
alter table public.plan_resumes enable row level security;
revoke all on public.plan_resumes from public,anon,authenticated;
grant select on public.plan_resumes to authenticated;
create policy read_plan_resumes on public.plan_resumes for select to authenticated
 using(user_id=(select auth.uid()) or (select app_private.has_role('owner')));

create function app_private.resume_deliveries(p_plan uuid,p_days integer[],p_expected_credit numeric)
returns integer language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); s public.subscriptions; o record; wanted uuid[]:='{}'; restored integer[]:='{}';
 previous numeric; remaining numeric; affected integer; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if uid is null or p_plan is null or p_days is null or cardinality(p_days) not between 1 and 90
  or array_ndims(p_days)<>1 or p_expected_credit is null or p_expected_credit<0 then
  raise exception 'Review the delivery selection';end if;
 -- The plan request and pause routines lock the same profile before modifying available credit.
 perform 1 from public.profiles where id=uid for update;
 if not found then raise exception 'Sign in to your customer account';end if;
 perform 1 from public.settings where id=1 and vacation_resume_enabled for share;
 if not found then raise exception 'Early return is currently paused';end if;
 select * into s from public.subscriptions where id=p_plan and user_id=uid and payment_status='verified'
  and status='active' and invoice_id is not null and end_date>today for update;
 if not found then raise exception 'Choose your active verified plan';end if;
 for o in select d.id,d.plan_day from public.orders d join public.delivery_skips k on k.order_id=d.id
  where d.subscription_id=s.id and d.user_id=uid and d.plan_day=any(p_days)
   and d.delivery_date>today and d.delivery_date between s.start_date and s.end_date
   and d.payment_status='verified' and d.status in ('payment_verified','assigned')
  order by d.plan_day for update of d,k loop
  wanted:=array_append(wanted,o.id);
  restored:=array_append(restored,o.plan_day::integer);
 end loop;
 if restored is distinct from p_days then raise exception 'Schedule changed. Review future skipped deliveries';end if;
 select available_credit into previous from public.plan_balances where user_id=uid;
 delete from public.delivery_skips where order_id=any(wanted);
 get diagnostics affected=row_count;
 if affected<>cardinality(p_days) then raise exception 'Refresh the schedule and try again';end if;
 -- The authoritative balance includes all existing plan reservations. Any exception rolls the deletion back.
 select available_credit into remaining from public.plan_balances where user_id=uid;
 if remaining is null or remaining<0 then raise exception 'Credit is already in use. Those dates remain skipped';end if;
 if previous-remaining is distinct from p_expected_credit then raise exception 'Credit changed. Refresh and review the schedule';end if;
 insert into public.plan_resumes(user_id,subscription_id,restored_days,credit_reversed) values(uid,p_plan,restored,p_expected_credit);
 return affected;
end $$;
create function public.resume_deliveries(p_plan uuid,p_days integer[],p_expected_credit numeric)
returns integer language sql security invoker set search_path='' as $$
 select app_private.resume_deliveries(p_plan,p_days,p_expected_credit)
$$;
revoke all on function app_private.resume_deliveries(uuid,integer[],numeric),public.resume_deliveries(uuid,integer[],numeric) from public,anon,authenticated;
grant execute on function app_private.resume_deliveries(uuid,integer[],numeric),public.resume_deliveries(uuid,integer[],numeric) to authenticated;

create function app_private.audit_vacation_controls() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
 values(auth.uid(),'store',jsonb_build_object('vacation_resume_enabled',old.vacation_resume_enabled),
 jsonb_build_object('vacation_resume_enabled',new.vacation_resume_enabled));
 return new;
end $$;
revoke all on function app_private.audit_vacation_controls() from public,anon,authenticated;
create trigger vacation_control_history after update of vacation_resume_enabled on public.settings
 for each row when (old.vacation_resume_enabled is distinct from new.vacation_resume_enabled)
 execute function app_private.audit_vacation_controls();
