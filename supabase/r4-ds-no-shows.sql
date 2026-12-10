-- Explicitly confirmed DS no-shows, independent of rankings and selection.
CREATE TABLE IF NOT EXISTS public.utw_ds_no_shows (
 member_id uuid NOT NULL REFERENCES public.utw_stat_members(id),
 event_date date NOT NULL,
 team text NOT NULL CHECK (team IN ('a','b')),
 status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cleared')),
 note text NOT NULL DEFAULT '' CHECK (length(note)<=500),
 updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(member_id,event_date,team)
);
ALTER TABLE public.utw_ds_no_shows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.utw_ds_no_shows FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.utw_ds_no_shows TO service_role;
