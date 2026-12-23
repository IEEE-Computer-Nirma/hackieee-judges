-- ==============================================================================
-- HackIEEE 2027: Judges Portal schema
-- ==============================================================================
-- Run once in: Supabase Dashboard -> SQL Editor -> New Query -> Paste & Run
-- (the same Supabase project as hack.ieeenirma.org). Safe to run again.
--
-- Only ADDS new tables, one view and functions. It never alters or writes to
-- registrations, teams, team_members, tracks or project_submissions.
-- ==============================================================================

-- 1. Settings (one row). `revision` goes up on every judging change; the app
--    uses it to decide which cached copy of the board is newer.
CREATE TABLE IF NOT EXISTS public.judging_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  judges_per_team INT NOT NULL DEFAULT 1 CHECK (judges_per_team BETWEEN 1 AND 10),
  revision BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.judging_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. Judges. No accounts: a judge picks their name in the portal.
CREATE TABLE IF NOT EXISTS public.judge_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  theme TEXT NOT NULL CHECK (theme IN ('healthcare', 'sustainability', 'fintech')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_judge_profiles_active_name
  ON public.judge_profiles (lower(btrim(name)))
  WHERE is_active;

-- 3. Which judge scores which team.
CREATE TABLE IF NOT EXISTS public.judge_assignments (
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  judge_id UUID NOT NULL REFERENCES public.judge_profiles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (team_id, judge_id)
);

CREATE INDEX IF NOT EXISTS idx_judge_assignments_judge
  ON public.judge_assignments (judge_id);

-- 4. Scores: five criteria, 0-10 each, one row per judge per team.
CREATE TABLE IF NOT EXISTS public.judge_scores (
  team_id UUID NOT NULL,
  judge_id UUID NOT NULL,
  technology SMALLINT NOT NULL CHECK (technology BETWEEN 0 AND 10),
  design SMALLINT NOT NULL CHECK (design BETWEEN 0 AND 10),
  business SMALLINT NOT NULL CHECK (business BETWEEN 0 AND 10),
  presentation SMALLINT NOT NULL CHECK (presentation BETWEEN 0 AND 10),
  inspiration SMALLINT NOT NULL CHECK (inspiration BETWEEN 0 AND 10),
  total SMALLINT GENERATED ALWAYS AS
    (technology + design + business + presentation + inspiration) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, judge_id),
  FOREIGN KEY (team_id, judge_id)
    REFERENCES public.judge_assignments (team_id, judge_id) ON DELETE CASCADE
);

-- 5. Three judges per SWE theme to start with. Rename them in /admin.
INSERT INTO public.judge_profiles (name, theme)
SELECT label || ' judge ' || n, theme
FROM (VALUES
  ('Healthcare', 'healthcare'),
  ('Sustainability', 'sustainability'),
  ('FinTech', 'fintech')
) AS t(label, theme)
CROSS JOIN generate_series(1, 3) AS n
WHERE NOT EXISTS (SELECT 1 FROM public.judge_profiles)
ORDER BY theme, n;

-- 6. Submitted SWE projects, with the theme resolved the way the main site does it.
CREATE OR REPLACE VIEW public.judging_projects
WITH (security_invoker = true) AS
SELECT
  ps.team_id,
  t.team_code,
  t.name AS team_name,
  t.leader_name,
  t.leader_university,
  t.member_count,
  CASE
    WHEN t.dev_theme IS NOT NULL THEN t.dev_theme::text
    WHEN lower(t.track_preference) LIKE '%health%' THEN 'healthcare'
    WHEN lower(t.track_preference) LIKE '%sustain%' THEN 'sustainability'
    WHEN lower(t.track_preference) LIKE '%fintech%' THEN 'fintech'
  END AS theme,
  ps.project_title,
  ps.tagline,
  ps.description,
  ps.tech_stack,
  ps.github_url,
  ps.youtube_url,
  NULLIF(btrim(ps.live_demo_url), '') AS live_demo_url,
  ps.submitted_at,
  ps.updated_at
FROM public.project_submissions ps
JOIN public.teams t ON t.id = ps.team_id
LEFT JOIN public.tracks tr ON tr.id = COALESCE(ps.track_id, t.track_id)
WHERE lower(COALESCE(ps.track_slug, tr.slug, split_part(t.track_preference, '/', 1))) = 'swe';

-- 7. The whole board as one JSON document: one query fills the cache for everyone.
CREATE OR REPLACE FUNCTION public.judging_board()
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'revision', s.revision,
    'judgesPerTeam', s.judges_per_team,
    'judges', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', j.id, 'name', j.name, 'theme', j.theme, 'isActive', j.is_active
      ) ORDER BY j.theme, j.created_at, j.id)
      FROM judge_profiles j
    ), '[]'::jsonb),
    'projects', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'teamId', p.team_id, 'teamCode', p.team_code, 'teamName', p.team_name,
        'theme', p.theme, 'title', p.project_title, 'tagline', p.tagline,
        'submittedAt', p.submitted_at, 'updatedAt', p.updated_at
      ) ORDER BY p.submitted_at, p.team_id)
      FROM judging_projects p
    ), '[]'::jsonb),
    'assignments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('teamId', a.team_id, 'judgeId', a.judge_id)
        ORDER BY a.assigned_at, a.team_id, a.judge_id)
      FROM judge_assignments a
    ), '[]'::jsonb),
    'scores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'teamId', c.team_id, 'judgeId', c.judge_id,
        'technology', c.technology, 'design', c.design, 'business', c.business,
        'presentation', c.presentation, 'inspiration', c.inspiration,
        'total', c.total, 'updatedAt', c.updated_at
      ) ORDER BY c.updated_at, c.team_id, c.judge_id)
      FROM judge_scores c
    ), '[]'::jsonb)
  )
  FROM judging_settings s
  WHERE s.id = 1;
$$;

-- 8. Internal: keeps assignments complete and, when asked, even.
--    Callers must bump the revision first, which also locks out other writers.
--    A team that already has a judge's scores is never taken from that judge.
CREATE OR REPLACE FUNCTION public.judging_sync_assignments(p_even_out BOOLEAN DEFAULT false)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_per_team INT;
  v_project RECORD;
  v_move RECORD;
  v_judge UUID;
BEGIN
  SELECT judges_per_team INTO v_per_team FROM judging_settings WHERE id = 1;

  -- Drop unscored assignments that no longer make sense (judge removed or moved
  -- to another theme, team changed theme or withdrew its project).
  DELETE FROM judge_assignments a
  WHERE NOT EXISTS (
      SELECT 1 FROM judge_scores c WHERE c.team_id = a.team_id AND c.judge_id = a.judge_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM judge_profiles j
      JOIN judging_projects p ON p.theme = j.theme
      WHERE j.id = a.judge_id AND j.is_active AND p.team_id = a.team_id
    );

  -- Judges per team was lowered: keep scored assignments, then the least busy judges.
  IF p_even_out THEN
    DELETE FROM judge_assignments a
    USING (
      SELECT x.team_id, x.judge_id, x.scored,
             row_number() OVER (
               PARTITION BY x.team_id ORDER BY x.scored DESC, x.load, x.assigned_at, x.judge_id
             ) AS keep_rank
      FROM (
        SELECT b.team_id, b.judge_id, b.assigned_at,
               (c.team_id IS NOT NULL) AS scored,
               count(*) OVER (PARTITION BY b.judge_id) AS load
        FROM judge_assignments b
        LEFT JOIN judge_scores c ON c.team_id = b.team_id AND c.judge_id = b.judge_id
      ) x
    ) r
    WHERE a.team_id = r.team_id AND a.judge_id = r.judge_id
      AND r.keep_rank > v_per_team AND NOT r.scored;
  END IF;

  -- Give every project its judges, always picking the least loaded judge in the theme.
  FOR v_project IN
    SELECT p.team_id, p.theme
    FROM judging_projects p
    WHERE p.theme IS NOT NULL
    ORDER BY p.submitted_at, p.team_id
  LOOP
    WHILE (SELECT count(*) FROM judge_assignments a WHERE a.team_id = v_project.team_id) < v_per_team
    LOOP
      SELECT j.id INTO v_judge
      FROM judge_profiles j
      LEFT JOIN judge_assignments a ON a.judge_id = j.id
      WHERE j.is_active
        AND j.theme = v_project.theme
        AND NOT EXISTS (
          SELECT 1 FROM judge_assignments x
          WHERE x.team_id = v_project.team_id AND x.judge_id = j.id
        )
      GROUP BY j.id, j.created_at
      ORDER BY count(a.team_id), j.created_at, j.id
      LIMIT 1;

      EXIT WHEN v_judge IS NULL;
      INSERT INTO judge_assignments (team_id, judge_id) VALUES (v_project.team_id, v_judge);
    END LOOP;
  END LOOP;

  IF NOT p_even_out THEN
    RETURN;
  END IF;

  -- Move one unscored team at a time from the busiest to the least busy judge of
  -- a theme until no two differ by more than one. Moves as few teams as possible.
  LOOP
    WITH loads AS (
      SELECT j.id, j.theme, count(a.team_id) AS n
      FROM judge_profiles j
      LEFT JOIN judge_assignments a ON a.judge_id = j.id
      WHERE j.is_active
      GROUP BY j.id, j.theme
    )
    SELECT a.team_id, f.id AS from_judge, t.id AS to_judge
    INTO v_move
    FROM loads f
    JOIN loads t ON t.theme = f.theme AND f.n - t.n >= 2
    JOIN judge_assignments a ON a.judge_id = f.id
    WHERE NOT EXISTS (
        SELECT 1 FROM judge_scores c WHERE c.team_id = a.team_id AND c.judge_id = a.judge_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM judge_assignments x WHERE x.team_id = a.team_id AND x.judge_id = t.id
      )
    ORDER BY f.n - t.n DESC, a.assigned_at DESC, a.team_id, t.id
    LIMIT 1;

    EXIT WHEN NOT FOUND;

    DELETE FROM judge_assignments
    WHERE team_id = v_move.team_id AND judge_id = v_move.from_judge;
    INSERT INTO judge_assignments (team_id, judge_id) VALUES (v_move.team_id, v_move.to_judge);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.judging_bump_revision()
RETURNS VOID
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  UPDATE judging_settings SET revision = revision + 1, updated_at = now() WHERE id = 1;
$$;

-- 9. Read path. New submissions get a judge here, so allocation needs no clicks.
--    Writes only when something is actually missing or out of date.
CREATE OR REPLACE FUNCTION public.judging_refresh()
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (
      SELECT 1
      FROM judging_projects p
      JOIN judge_profiles j ON j.theme = p.theme AND j.is_active
      WHERE NOT EXISTS (
          SELECT 1 FROM judge_assignments a WHERE a.team_id = p.team_id AND a.judge_id = j.id
        )
        AND (SELECT count(*) FROM judge_assignments a WHERE a.team_id = p.team_id)
          < (SELECT s.judges_per_team FROM judging_settings s WHERE s.id = 1)
    )
    OR EXISTS (
      SELECT 1
      FROM judge_assignments a
      WHERE NOT EXISTS (
          SELECT 1 FROM judge_scores c WHERE c.team_id = a.team_id AND c.judge_id = a.judge_id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM judge_profiles j
          JOIN judging_projects p ON p.theme = j.theme
          WHERE j.id = a.judge_id AND j.is_active AND p.team_id = a.team_id
        )
    )
  THEN
    PERFORM judging_bump_revision();
    PERFORM judging_sync_assignments(false);
  END IF;

  RETURN judging_board();
END;
$$;

-- 10. A judge saves (or updates) their scores for an assigned team.
CREATE OR REPLACE FUNCTION public.judging_submit_score(
  p_judge_id UUID,
  p_team_id UUID,
  p_technology INT,
  p_design INT,
  p_business INT,
  p_presentation INT,
  p_inspiration INT
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();

  IF NOT EXISTS (SELECT 1 FROM judge_profiles WHERE id = p_judge_id AND is_active) THEN
    RAISE EXCEPTION 'JUDGE_NOT_ACTIVE';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM judge_assignments WHERE team_id = p_team_id AND judge_id = p_judge_id
  ) THEN
    RAISE EXCEPTION 'NOT_ASSIGNED';
  END IF;

  INSERT INTO judge_scores AS c
    (team_id, judge_id, technology, design, business, presentation, inspiration)
  VALUES
    (p_team_id, p_judge_id, p_technology, p_design, p_business, p_presentation, p_inspiration)
  ON CONFLICT (team_id, judge_id) DO UPDATE SET
    technology = EXCLUDED.technology,
    design = EXCLUDED.design,
    business = EXCLUDED.business,
    presentation = EXCLUDED.presentation,
    inspiration = EXCLUDED.inspiration,
    updated_at = now();

  RETURN judging_board();
END;
$$;

-- 11. Admin: add a judge (p_judge_id NULL) or edit one.
CREATE OR REPLACE FUNCTION public.judging_save_judge(p_judge_id UUID, p_name TEXT, p_theme TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_theme TEXT;
BEGIN
  PERFORM judging_bump_revision();

  IF EXISTS (
    SELECT 1 FROM judge_profiles
    WHERE is_active
      AND lower(btrim(name)) = lower(btrim(p_name))
      AND id IS DISTINCT FROM p_judge_id
  ) THEN
    RAISE EXCEPTION 'JUDGE_NAME_TAKEN';
  END IF;

  IF p_judge_id IS NULL THEN
    INSERT INTO judge_profiles (name, theme) VALUES (btrim(p_name), p_theme);
  ELSE
    SELECT theme INTO v_theme FROM judge_profiles WHERE id = p_judge_id;
    IF v_theme IS NULL THEN
      RAISE EXCEPTION 'JUDGE_NOT_FOUND';
    END IF;
    IF v_theme <> p_theme AND EXISTS (SELECT 1 FROM judge_scores WHERE judge_id = p_judge_id) THEN
      RAISE EXCEPTION 'JUDGE_HAS_SCORES';
    END IF;
    UPDATE judge_profiles SET name = btrim(p_name), theme = p_theme WHERE id = p_judge_id;
  END IF;

  PERFORM judging_sync_assignments(false);
  RETURN judging_board();
END;
$$;

-- 12. Admin: remove or restore a judge. Teams they had not scored go to the
--     other judges. A judge with scores is only hidden, so no score is lost.
CREATE OR REPLACE FUNCTION public.judging_set_judge_active(p_judge_id UUID, p_active BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name TEXT;
BEGIN
  PERFORM judging_bump_revision();

  SELECT name INTO v_name FROM judge_profiles WHERE id = p_judge_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'JUDGE_NOT_FOUND';
  END IF;

  IF p_active THEN
    IF EXISTS (
      SELECT 1 FROM judge_profiles
      WHERE is_active AND id <> p_judge_id AND lower(btrim(name)) = lower(btrim(v_name))
    ) THEN
      RAISE EXCEPTION 'JUDGE_NAME_TAKEN';
    END IF;
    UPDATE judge_profiles SET is_active = true WHERE id = p_judge_id;
  ELSIF EXISTS (SELECT 1 FROM judge_scores WHERE judge_id = p_judge_id) THEN
    UPDATE judge_profiles SET is_active = false WHERE id = p_judge_id;
  ELSE
    DELETE FROM judge_profiles WHERE id = p_judge_id;
  END IF;

  PERFORM judging_sync_assignments(false);
  RETURN judging_board();
END;
$$;

-- 13. Admin: hand a team to another judge of the same theme.
CREATE OR REPLACE FUNCTION public.judging_move_team(p_team_id UUID, p_from_judge UUID, p_to_judge UUID)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();

  IF NOT EXISTS (
    SELECT 1
    FROM judge_profiles j
    JOIN judging_projects p ON p.theme = j.theme
    WHERE j.id = p_to_judge AND j.is_active AND p.team_id = p_team_id
  ) THEN
    RAISE EXCEPTION 'JUDGE_WRONG_THEME';
  END IF;
  IF EXISTS (SELECT 1 FROM judge_scores WHERE team_id = p_team_id AND judge_id = p_from_judge) THEN
    RAISE EXCEPTION 'ALREADY_SCORED';
  END IF;
  IF EXISTS (SELECT 1 FROM judge_assignments WHERE team_id = p_team_id AND judge_id = p_to_judge) THEN
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END IF;

  DELETE FROM judge_assignments WHERE team_id = p_team_id AND judge_id = p_from_judge;
  IF NOT FOUND THEN
    -- The board changed since the admin loaded it.
    RAISE EXCEPTION 'NOT_ASSIGNED';
  END IF;
  INSERT INTO judge_assignments (team_id, judge_id) VALUES (p_team_id, p_to_judge);

  RETURN judging_board();
END;
$$;

-- 14. Admin: how many judges score each team.
CREATE OR REPLACE FUNCTION public.judging_set_judges_per_team(p_count INT)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();
  UPDATE judging_settings SET judges_per_team = p_count WHERE id = 1;
  PERFORM judging_sync_assignments(true);
  RETURN judging_board();
END;
$$;

-- 15. Admin: even out the teams per judge.
CREATE OR REPLACE FUNCTION public.judging_even_out()
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();
  PERFORM judging_sync_assignments(true);
  RETURN judging_board();
END;
$$;

-- 16. One project's full submission, loaded only when a judge opens it.
CREATE OR REPLACE FUNCTION public.judging_project(p_team_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'teamId', p.team_id, 'teamCode', p.team_code, 'teamName', p.team_name,
    'leaderName', p.leader_name, 'leaderUniversity', p.leader_university,
    'memberCount', p.member_count, 'theme', p.theme,
    'title', p.project_title, 'tagline', p.tagline, 'description', p.description,
    'techStack', p.tech_stack, 'githubUrl', p.github_url, 'youtubeUrl', p.youtube_url,
    'liveDemoUrl', p.live_demo_url, 'submittedAt', p.submitted_at, 'updatedAt', p.updated_at
  )
  FROM judging_projects p
  WHERE p.team_id = p_team_id;
$$;

-- 17. Admin access uses the main site's organizer list.
CREATE OR REPLACE FUNCTION public.judging_find_admin(p_email TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object('email', a.email, 'name', a.full_name, 'role', a.role)
  FROM admin_users a
  WHERE a.is_active AND lower(btrim(a.email)) = lower(btrim(p_email))
  LIMIT 1;
$$;

-- 18. Lock everything down: only the portal's server (service role) gets in.
ALTER TABLE public.judging_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_scores ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_name TEXT;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'judging_settings', 'judge_profiles', 'judge_assignments', 'judge_scores', 'judging_projects'
  ] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v_name);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', v_name);
  END LOOP;

  FOR v_name IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'judging\_%'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_name);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_name);
  END LOOP;
END $$;

-- Make the new functions visible to the API straight away.
NOTIFY pgrst, 'reload schema';
