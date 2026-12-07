create or replace function public.utw_double_train_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
 category text;
 expected text;
 w date;
 cal_start date;
 leaders uuid[] := array['9e913464-558a-44b9-ba0b-35dfba2f9c6a'::uuid,'115bf671-a7fc-4c30-a5cd-4042af956b7e'::uuid,'c447db67-02f0-48f3-a0bf-e3ba37fddfe2'::uuid,'038f0c32-5428-450c-8a39-7f98b7b3652d'::uuid,'ea01ce15-b96d-41dd-a4d2-3d7e6b3518c0'::uuid,'e4367cfd-9200-4132-8a67-f70066bac06b'::uuid,'f98a2b36-49d4-4a5e-b3d0-83ceb5f282ba'::uuid,'2a451fb1-d082-453e-aaea-fe7081a772ea'::uuid,'ac0e6c60-a8e7-44c7-9891-55bec518448d'::uuid,'ebab9318-c776-4874-9a6c-a89fa5b35670'::uuid,'4336d601-8e69-474c-8c04-89ad5e7c063c'::uuid];
begin
 if new.train_date < date '2026-12-07' then return new; end if;
 if tg_op='UPDATE' and new.train_date=old.train_date and new.slot=old.slot and new.source=old.source and new.member_id=old.member_id and new.vip_member_id is not distinct from old.vip_member_id then return new; end if;
 perform pg_catalog.pg_advisory_xact_lock(1395007);
 if new.slot !~ '^Train [12] · (00:00|12:00) ST · ' or
    (left(new.slot,7)='Train 1' and position('00:00 ST' in new.slot)=0) or
    (left(new.slot,7)='Train 2' and position('12:00 ST' in new.slot)=0) then
  raise exception 'Invalid train slot; use Train 1 or Train 2 with server time'; end if;
 category := public.utw_double_train_category(new.source,new.slot,new.train_date);
 expected := (array['vs','ds','donations','never','r4','roulette','r4'])[extract(dow from new.train_date)::int+1];
 if category is distinct from expected then raise exception 'Train category does not match the weekly schedule'; end if;
 if new.vip_member_id is null or new.member_id=new.vip_member_id then raise exception 'Choose two different members'; end if;
 if (new.member_id=any(leaders)) is distinct from (category='r4') or (new.vip_member_id=any(leaders)) is distinct from (category='r4') then raise exception 'R4/5 seats are exclusive to leadership trains'; end if;
 if (select count(*) from public.utw_stat_members where id in (new.member_id,new.vip_member_id) and archived_at is null)<>2 then raise exception 'Both members must be active'; end if;
 if exists(select 1 from public.utw_stat_exceptions e where e.member_id in(new.member_id,new.vip_member_id) and e.active and e.starts_on<=new.train_date and e.ends_on>=new.train_date and e.scope in ('all',category)) then raise exception 'An active selection exception blocks this seat'; end if;
 if exists(select 1 from public.utw_stat_awards a where a.id<>new.id and a.train_date=new.train_date and (left(a.slot,7)=left(new.slot,7) or a.member_id in(new.member_id,new.vip_member_id) or a.vip_member_id in(new.member_id,new.vip_member_id))) then raise exception 'Train slot or member already assigned on this date'; end if;
 w:=date_trunc('week',new.train_date::timestamp)::date;
 cal_start:=date '2026-08-03'+(floor((new.train_date-date '2026-08-03')/35.0)::int*35);
 if exists(select 1 from public.utw_stat_awards a where a.id<>new.id and a.train_date>=w and a.train_date<w+7 and a.member_id=new.member_id) then raise exception 'Conductor already assigned this server week'; end if;
 if exists(select 1 from public.utw_stat_awards a where a.id<>new.id and a.train_date>=w and a.train_date<w+7 and a.vip_member_id=new.vip_member_id) then raise exception 'VIP already assigned this server week'; end if;
 if category<>'r4' and exists(select 1 from public.utw_stat_awards a where a.id<>new.id and a.train_date>=cal_start and a.train_date<cal_start+35 and a.member_id=new.member_id and public.utw_double_train_category(a.source,a.slot,a.train_date)=category) then raise exception 'Conductor already awarded this category in this five-week calendar'; end if;
 if category<>'r4' and exists(select 1 from public.utw_stat_awards a where a.id<>new.id and a.train_date>=cal_start and a.train_date<cal_start+35 and a.vip_member_id=new.vip_member_id and public.utw_double_train_category(a.source,a.slot,a.train_date)=category) then raise exception 'VIP already awarded this category in this five-week calendar'; end if;
 return new;
end $$;
revoke all on function public.utw_double_train_guard() from public,anon,authenticated;
grant execute on function public.utw_double_train_guard() to service_role;

notify pgrst,'reload schema';
