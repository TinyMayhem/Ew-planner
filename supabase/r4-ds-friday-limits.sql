-- Desert Storm: one team can have at most 30 players, on Friday only.
-- A cleared legacy wrong-date record may remain empty for audit history.
CREATE OR REPLACE FUNCTION public.utw_ds_team_apply(p_season text, p_date date, p_team text, p_mode text, p_rows jsonb, p_revision integer, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
 rec public.utw_ds_team_rankings%rowtype;
 other_rows jsonb;
 original_rows jsonb;
 combined jsonb;
 item jsonb;
 mid uuid;
 points bigint;
 seen uuid[]:=array[]::uuid[];
 count_rows integer;
begin
 if p_team not in ('a','b') or p_mode not in ('append','replace','clear')
   or p_date is null or length(trim(p_actor))<2 or length(p_actor)>80
   or jsonb_typeof(p_rows)<>'array' then
   raise exception 'Choose a valid Desert Storm date, team, and upload method';
 end if;
 if p_mode<>'clear' and extract(isodow from p_date)<>5 then raise exception 'DS results must be dated Friday'; end if;
 count_rows:=jsonb_array_length(p_rows);
 if (p_mode='clear' and count_rows<>0) or (p_mode<>'clear' and (count_rows<1 or count_rows>30)) then raise exception 'Review 1 to 30 ranked players, or clear an existing team'; end if;
 select * into rec from public.utw_ds_team_rankings
  where season_id=p_season and event_date=p_date and team=p_team for update;
 if found then
  if rec.revision<>p_revision then
   raise exception 'Team results changed since you opened them. Refresh and retry.';
  end if;
  original_rows:=rec.rows;
 else
  if coalesce(p_revision,0)<>0 then raise exception 'Team results changed since you opened them. Refresh and retry.'; end if;
  original_rows:='[]'::jsonb;
  insert into public.utw_ds_team_rankings(season_id,event_date,team,updated_by)
   values(p_season,p_date,p_team,p_actor) returning * into rec;
 end if;
 combined:=case when p_mode in ('replace','clear') then '[]'::jsonb else original_rows end;
 for item in select value from jsonb_array_elements(p_rows) loop
  begin
   mid:=(item->>'member_id')::uuid;
   points:=(item->>'points')::bigint;
  exception when others then raise exception 'Invalid DS member ID or score';
  end;
  if points<0 or points>9007199254740991 or mid=any(seen) then raise exception 'Duplicate DS player or invalid nonnegative score'; end if;
  if not exists(select 1 from public.utw_stat_members where id=mid) then raise exception 'Unknown DS roster member'; end if;
  seen:=array_append(seen,mid);
  -- A reviewed re-upload replaces that member's old score, not adds another score.
  select coalesce(jsonb_agg(v),'[]'::jsonb) into combined
  from jsonb_array_elements(combined) v where v->>'member_id'<>mid::text;
  combined:=combined||jsonb_build_array(jsonb_build_object('member_id',mid,'points',points));
 end loop;
 if jsonb_array_length(combined)>30 then raise exception 'Maximum 30 players per DS team, including existing scores'; end if;
 -- An R4 typo must not silently count a member on two different teams.
 select coalesce(other.rows,'[]'::jsonb) into other_rows
  from public.utw_ds_team_rankings other
  where other.season_id=p_season and other.event_date=p_date and other.team<>p_team;
 if exists(
  select 1 from jsonb_array_elements(combined) a
   join jsonb_array_elements(other_rows) b on a->>'member_id'=b->>'member_id'
 ) then raise exception 'One or more players are already recorded on the opposite DS team for this date'; end if;
 update public.utw_ds_team_rankings
 set rows=combined,revision=revision+1,updated_by=p_actor,updated_at=now()
 where id=rec.id;
 insert into public.utw_ds_team_changes(ranking_id,season_id,event_date,team,action,before_rows,after_rows,actor)
 values(rec.id,p_season,p_date,p_team,p_mode,original_rows,combined,p_actor);
 return jsonb_build_object('ok',true,'id',rec.id,'revision',rec.revision+1,
  'team',p_team,'event_date',p_date,'count',jsonb_array_length(combined));
end;$function$;

ALTER TABLE public.utw_ds_team_rankings
 ADD CONSTRAINT utw_ds_team_rankings_max_30 CHECK (jsonb_array_length(rows) <= 30),
 ADD CONSTRAINT utw_ds_team_rankings_friday_only CHECK (jsonb_array_length(rows)=0 OR extract(isodow from event_date)=5);
