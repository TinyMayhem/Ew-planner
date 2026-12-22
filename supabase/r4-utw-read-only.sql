-- Additional view-only UTW permission for selected VON accounts; deny by default.
alter table public.utw_r4_accounts
 add column if not exists utw_read_only boolean not null default false;
