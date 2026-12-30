-- Private directory metadata. Existing member IDs and historical references are retained.
alter table public.utw_stat_members
 add column if not exists deleted_at timestamptz,
 add column if not exists train_leader boolean not null default false,
 add column if not exists train_benched boolean not null default false,
 add column if not exists rank smallint check (rank between 1 and 5);
-- Seed only once from the verified existing train rotation, not from mutable names.
update public.utw_stat_members set train_leader=true,rank=4
where id in ('c447db67-02f0-48f3-a0bf-e3ba37fddfe2','9e913464-558a-44b9-ba0b-35dfba2f9c6a','115bf671-a7fc-4c30-a5cd-4042af956b7e','f98a2b36-49d4-4a5e-b3d0-83ceb5f282ba','e4367cfd-9200-4132-8a67-f70066bac06b','ea01ce15-b96d-41dd-a4d2-3d7e6b3518c0','038f0c32-5428-450c-8a39-7f98b7b3652d','ac0e6c60-a8e7-44c7-9891-55bec518448d','2a451fb1-d082-453e-aaea-fe7081a772ea','4336d601-8e69-474c-8c04-89ad5e7c063c','ebab9318-c776-4874-9a6c-a89fa5b35670')
and rank is null;
alter table public.utw_stat_members enable row level security;
-- All rows are committed together, with the same lock/optimistic ledger check
-- as the existing single-seat function. If any row fails, none are saved.
create or replace function public.utw_double_train_week_write(p_expected jsonb,p_rows jsonb,p_actor text,p_actor_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 ledger jsonb;
 r jsonb;
 outcome jsonb;
 c uuid;
 v uuid;
 d date;
 cnt integer:=0;
begin
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>14 or nullif(btrim(p_actor),'') is null then raise exception 'Invalid weekly plan'; end if;
 lock table public.utw_stat_members,public.utw_stat_exceptions in share mode;
 lock table public.utw_stat_awards in share row exclusive mode;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'train_date',a.train_date,'slot',a.slot,'source',a.source,'member_id',a.member_id,'vip_member_id',a.vip_member_id,'season_id',a.season_id) order by a.id),'[]'::jsonb) into ledger from public.utw_stat_awards a;
 if ledger is distinct from p_expected then raise exception 'Train ledger changed; refresh before saving' using errcode='40001';end if;
 for r in select value from jsonb_array_elements(p_rows) loop
  c:=(r->>'member_id')::uuid;v:=(r->>'vip_member_id')::uuid;d:=(r->>'train_date')::date;
  if c=v or (select count(*) from public.utw_stat_members where id in(c,v) and archived_at is null and not train_benched and train_leader=(r->>'source'='r4') and (id<>v or rank is distinct from 1))<>2 then raise exception 'Member eligibility changed; refresh'; end if;
  if exists(select 1 from public.utw_stat_exceptions where member_id in(c,v) and active and starts_on<=d and ends_on>=d and (scope='all' or scope=r->>'source' or scope='vs' and r->>'slot' like '%VS Save%')) then raise exception 'Member exception changed; refresh';end if;
  if exists(select 1 from public.utw_stat_awards where train_date=d and left(slot,7)=left(r->>'slot',7)) then raise exception 'Seat already assigned; refresh';end if;
  outcome:=public.utw_double_train_write('save',ledger,null,d,r->>'slot',r->>'source',c,v,r->>'reason','post-s5',p_actor,p_actor_id);
  if not coalesce((outcome->>'ok')::boolean,false) then raise exception 'Weekly write failed';end if;
  cnt:=cnt+1;
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'train_date',a.train_date,'slot',a.slot,'source',a.source,'member_id',a.member_id,'vip_member_id',a.vip_member_id,'season_id',a.season_id) order by a.id),'[]'::jsonb) into ledger from public.utw_stat_awards a;
 end loop;
 return jsonb_build_object('ok',true,'count',cnt);
end $$;
revoke all on function public.utw_double_train_week_write(jsonb,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.utw_double_train_week_write(jsonb,jsonb,text,uuid) to service_role;
