-- Private R4 evidence only. Apply before enabling attendance edits in production.
CREATE TABLE IF NOT EXISTS public.utw_watchlist_evidence (
 member_id uuid NOT NULL REFERENCES public.utw_stat_members(id),
 event_date date NOT NULL,
 kind text NOT NULL CHECK (kind IN ('war','ds','review_start')),
 event text NOT NULL CHECK (length(event) BETWEEN 1 AND 100),
 status text NOT NULL,
 note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(member_id,event_date,kind,event),
 CHECK ((kind='war' AND status IN ('attended','missed','no_show','excused','unknown'))
 OR (kind='ds' AND status IN ('attended','no_show','excused','unknown'))
 OR (kind='review_start' AND status IN ('reset','unknown')))
);
ALTER TABLE public.utw_watchlist_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.utw_watchlist_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.utw_watchlist_evidence TO service_role;
