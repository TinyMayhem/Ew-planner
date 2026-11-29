create table if not exists public.utw_daily_checklists (
 season text primary key check (season ~ '^(post-)?s([1-9]|[1-9][0-9])$'),
 tasks jsonb not null default '[]'::jsonb check (jsonb_typeof(tasks)='array' and jsonb_array_length(tasks)<=100),
 revision integer not null default 1 check (revision>0),
 updated_at timestamptz not null default now(),
 updated_by text not null
);
alter table public.utw_daily_checklists enable row level security;
revoke all on public.utw_daily_checklists from public,anon,authenticated;
grant select,insert,update on public.utw_daily_checklists to service_role;
insert into public.utw_daily_checklists(season,tasks,updated_by) values ('post-s5',$tasks$[{"id":"task-1","name":"Complete radar tasks","cat":0,"active":true,"days":[],"note":""},{"id":"task-2","name":"Claim daily free rewards","cat":0,"active":true,"days":[],"note":""},{"id":"task-3","name":"Donate to alliance tech","cat":0,"active":true,"days":[],"note":""},{"id":"task-4","name":"Complete today's VS tasks","cat":1,"active":true,"days":[],"note":""},{"id":"task-5","name":"Complete seasonal missions","cat":2,"active":true,"days":[],"note":""},{"id":"task-6","name":"Collect seasonal resources","cat":2,"active":true,"days":[],"note":""},{"id":"task-7","name":"Read alliance mail","cat":3,"active":true,"days":[],"note":""},{"id":"task-8","name":"Arena","cat":0,"active":true,"days":[],"note":""}]$tasks$::jsonb,'Initial approved preview') on conflict (season) do nothing;
