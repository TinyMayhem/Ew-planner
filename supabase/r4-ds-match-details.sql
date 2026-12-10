-- Additive migration: opponent metadata for individual DS team scoreboards.
-- Existing scores, outcomes and podium archives remain unchanged.
begin;
alter table public.utw_ds_team_rankings add column if not exists opponent text
 check (opponent is null or char_length(opponent) between 1 and 120);
alter table public.utw_ds_team_changes add column if not exists before_opponent text;
alter table public.utw_ds_team_changes add column if not exists after_opponent text;
alter table public.utw_ds_team_changes drop constraint if exists utw_ds_team_changes_action_check;
alter table public.utw_ds_team_changes add constraint utw_ds_team_changes_action_check
 check (action in ('append','replace','clear','match_details'));

create or replace function public.utw_ds_team_apply_match(
 p_season text, p_date date, p_team text, p_mode text, p_rows jsonb,
 p_revision integer, p_actor text, p_outcome text, p_opponent text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 prior public.utw_ds_team_rankings%rowtype;
 result jsonb;
 ranking_id uuid;
 next_opponent text;
 next_outcome text;
begin
 if p_date is null or p_team not in ('a','b') or p_mode not in ('append','replace','clear','match_details')
   or p_revision is null or p_revision < 0
   or p_actor is null or char_length(trim(p_actor)) not between 2 and 80
   or (p_outcome is not null and p_outcome not in ('win','loss'))
   or (p_opponent is not null and char_length(trim(p_opponent)) > 120)
 then raise exception 'Invalid DS match details'; end if;
 select * into prior from public.utw_ds_team_rankings
 where season_id=p_season and event_date=p_date and team=p_team for update;
 if p_mode='match_details' then
  if prior.id is null or prior.revision<>p_revision then
   raise exception 'Team results changed. Refresh and retry.';
  end if;
  next_opponent:=case when p_opponent is null then prior.opponent else nullif(trim(p_opponent),'') end;
  next_outcome:=coalesce(p_outcome,prior.outcome);
  update public.utw_ds_team_rankings set opponent=next_opponent,outcome=next_outcome,
   revision=revision+1,updated_by=p_actor,updated_at=now() where id=prior.id;
  insert into public.utw_ds_team_changes(ranking_id,season_id,event_date,team,action,before_rows,after_rows,actor,before_outcome,after_outcome,before_opponent,after_opponent)
   values(prior.id,p_season,p_date,p_team,'match_details',prior.rows,prior.rows,p_actor,prior.outcome,next_outcome,prior.opponent,next_opponent);
  return jsonb_build_object('ok',true,'id',prior.id,'revision',prior.revision+1,'opponent',next_opponent,'outcome',next_outcome);
 end if;
 result:=public.utw_ds_team_apply_outcome(p_season,p_date,p_team,p_mode,p_rows,p_revision,p_actor,p_outcome);
 ranking_id:=(result->>'id')::uuid;
 next_opponent:=coalesce(nullif(trim(p_opponent),''),prior.opponent);
 update public.utw_ds_team_rankings set opponent=next_opponent where id=ranking_id;
 update public.utw_ds_team_changes set before_opponent=prior.opponent,after_opponent=next_opponent
 where id=(select max(c.id) from public.utw_ds_team_changes c where c.ranking_id=(result->>'id')::uuid);
 return result||jsonb_build_object('opponent',next_opponent);
end; $$;
revoke all on function public.utw_ds_team_apply_match(text,date,text,text,jsonb,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.utw_ds_team_apply_match(text,date,text,text,jsonb,integer,text,text,text) to service_role;
commit;
