-- ==============================================================================
-- HackIEEE 2027: Judges Portal schema
-- ==============================================================================
-- Run in: Supabase Dashboard -> SQL Editor -> New Query -> Paste & Run
-- (the same Supabase project as hack.ieeenirma.org).
--
-- Safe to run again, and it upgrades the first version of this portal in place.
-- It only creates judging_* and judge_* objects. It reads the main site's tables
-- (teams, tracks, project_submissions, admin_users) and never writes to them.
-- ==============================================================================

-- 1. Settings (one row). `revision` goes up on every judging change; the app
--    uses it to decide which cached copy of the board is newer.
CREATE TABLE IF NOT EXISTS public.judging_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  revision BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.judging_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. Groups of 3 to 4 judges. New teams go to a group with their theme.
--    A group without a theme takes teams that match no other group.
CREATE TABLE IF NOT EXISTS public.judge_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  theme TEXT CHECK (theme IN ('healthcare', 'sustainability', 'fintech')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_judge_groups_name
  ON public.judge_groups (lower(btrim(name)));

-- 3. People. The email is the Google account they sign in with. `is_admin` opens
--    the admin portal here, and gives no rights on the main site.
CREATE TABLE IF NOT EXISTS public.judge_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE public.judge_profiles
  ADD COLUMN IF NOT EXISTS email TEXT CHECK (email = lower(btrim(email))),
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.judge_groups(id) ON DELETE SET NULL;

DROP INDEX IF EXISTS public.idx_judge_profiles_active_name;
CREATE UNIQUE INDEX IF NOT EXISTS idx_judge_profiles_email ON public.judge_profiles (email);
CREATE INDEX IF NOT EXISTS idx_judge_profiles_group ON public.judge_profiles (group_id);

-- 4. Which group has a team, and which judges score it. The judges start as the
--    whole group. An admin can then change them for one team.
CREATE TABLE IF NOT EXISTS public.judge_team_groups (
  team_id UUID PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.judge_groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_judge_team_groups_group ON public.judge_team_groups (group_id);

CREATE TABLE IF NOT EXISTS public.judge_assignments (
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  judge_id UUID NOT NULL REFERENCES public.judge_profiles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (team_id, judge_id)
);

CREATE INDEX IF NOT EXISTS idx_judge_assignments_judge
  ON public.judge_assignments (judge_id);

-- 5. Scores: five criteria, 0-5 each, one row per judge per team.
CREATE TABLE IF NOT EXISTS public.judge_scores (
  team_id UUID NOT NULL,
  judge_id UUID NOT NULL,
  technology SMALLINT NOT NULL CHECK (technology BETWEEN 0 AND 5),
  design SMALLINT NOT NULL CHECK (design BETWEEN 0 AND 5),
  business SMALLINT NOT NULL CHECK (business BETWEEN 0 AND 5),
  presentation SMALLINT NOT NULL CHECK (presentation BETWEEN 0 AND 5),
  inspiration SMALLINT NOT NULL CHECK (inspiration BETWEEN 0 AND 5),
  total SMALLINT GENERATED ALWAYS AS
    (technology + design + business + presentation + inspiration) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, judge_id),
  FOREIGN KEY (team_id, judge_id)
    REFERENCES public.judge_assignments (team_id, judge_id) ON DELETE CASCADE
);

-- 6. One group per theme to start with.
INSERT INTO public.judge_groups (name, theme, created_at)
SELECT name, theme, now() - interval '1 second' + place * interval '1 millisecond'
FROM (VALUES
  ('Healthcare', 'healthcare', 1),
  ('Sustainability', 'sustainability', 2),
  ('FinTech', 'fintech', 3)
) AS t(name, theme, place)
WHERE NOT EXISTS (SELECT 1 FROM public.judge_groups);

-- 7. Upgrade from the first version: judges had a theme instead of a group, and
--    scores went from 0 to 10, or from 1 to 5 in one variant. Only 0 to 10 scores
--    are halved. Does nothing on a new install or a second run.
DO $$
DECLARE
  v_criterion TEXT;
  v_limits TEXT := (
    SELECT string_agg(pg_get_constraintdef(oid), ' ') FROM pg_constraint
    WHERE conrelid = 'public.judge_scores'::regclass AND contype = 'c'
  );
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'judge_profiles' AND column_name = 'theme'
  ) THEN
    UPDATE public.judge_profiles j
    SET group_id = r.group_id
    FROM (
      SELECT p.id, g.id AS group_id,
             row_number() OVER (PARTITION BY g.id ORDER BY p.created_at, p.id) AS place
      FROM public.judge_profiles p
      JOIN public.judge_groups g ON g.theme = p.theme
      WHERE p.is_active
    ) r
    WHERE r.id = j.id AND r.place <= 4;
    ALTER TABLE public.judge_profiles DROP COLUMN theme;
  END IF;

  IF v_limits LIKE '%<= 10%' OR v_limits LIKE '%>= 1)%' THEN
    FOREACH v_criterion IN ARRAY ARRAY['technology', 'design', 'business', 'presentation', 'inspiration'] LOOP
      EXECUTE format('ALTER TABLE public.judge_scores DROP CONSTRAINT %I', 'judge_scores_' || v_criterion || '_check');
      IF v_limits LIKE '%<= 10%' THEN
        EXECUTE format('UPDATE public.judge_scores SET %1$I = round(%1$I / 2.0)', v_criterion);
      END IF;
      EXECUTE format('ALTER TABLE public.judge_scores ADD CONSTRAINT %I CHECK (%I BETWEEN 0 AND 5)',
        'judge_scores_' || v_criterion || '_check', v_criterion);
    END LOOP;
  END IF;
END $$;

ALTER TABLE public.judging_settings DROP COLUMN IF EXISTS judges_per_team;
DROP FUNCTION IF EXISTS public.judging_sync_assignments(BOOLEAN);
DROP FUNCTION IF EXISTS public.judging_save_judge(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.judging_move_team(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.judging_set_judges_per_team(INT);
DROP FUNCTION IF EXISTS public.judging_find_admin(TEXT);

-- 8. Three judges per group to start with. Rename them and add their emails in /admin.
INSERT INTO public.judge_profiles (name, group_id, created_at)
SELECT g.name || ' judge ' || n, g.id, g.created_at + n * interval '10 milliseconds'
FROM public.judge_groups g
CROSS JOIN generate_series(1, 3) AS n
WHERE NOT EXISTS (SELECT 1 FROM public.judge_profiles);

-- 9. Submitted SWE projects, with the theme resolved the way the main site does it.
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

-- 10. The whole board as one JSON document: one query fills the cache for everyone.
CREATE OR REPLACE FUNCTION public.judging_board()
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH projects AS MATERIALIZED (
    SELECT p.team_id, p.team_code, p.team_name, p.theme, p.project_title, p.tagline,
           p.submitted_at, p.updated_at, t.group_id
    FROM judging_projects p
    LEFT JOIN judge_team_groups t ON t.team_id = p.team_id
  )
  SELECT jsonb_build_object(
    'revision', s.revision,
    'organizers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('email', lower(btrim(a.email)), 'name', a.full_name) ORDER BY a.email)
      FROM admin_users a
      WHERE a.is_active
    ), '[]'::jsonb),
    'groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'theme', g.theme)
        ORDER BY g.created_at, g.id)
      FROM judge_groups g
    ), '[]'::jsonb),
    'judges', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', j.id, 'name', j.name, 'email', j.email, 'groupId', j.group_id,
        'isAdmin', j.is_admin, 'isActive', j.is_active
      ) ORDER BY j.created_at, j.id)
      FROM judge_profiles j
    ), '[]'::jsonb),
    'projects', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'teamId', p.team_id, 'teamCode', p.team_code, 'teamName', p.team_name,
        'theme', p.theme, 'groupId', p.group_id, 'title', p.project_title, 'tagline', p.tagline,
        'submittedAt', p.submitted_at, 'updatedAt', p.updated_at
      ) ORDER BY p.submitted_at, p.team_id)
      FROM projects p
    ), '[]'::jsonb),
    'assignments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('teamId', a.team_id, 'judgeId', a.judge_id)
        ORDER BY a.assigned_at, a.team_id, a.judge_id)
      FROM judge_assignments a
      WHERE a.team_id IN (SELECT p.team_id FROM projects p)
    ), '[]'::jsonb),
    'scores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'teamId', c.team_id, 'judgeId', c.judge_id,
        'technology', c.technology, 'design', c.design, 'business', c.business,
        'presentation', c.presentation, 'inspiration', c.inspiration,
        'total', c.total, 'updatedAt', c.updated_at
      ) ORDER BY c.updated_at, c.team_id, c.judge_id)
      FROM judge_scores c
      WHERE c.team_id IN (SELECT p.team_id FROM projects p)
    ), '[]'::jsonb)
  )
  FROM judging_settings s
  WHERE s.id = 1;
$$;

-- 11. Every change starts here. It also locks the row, so changes run one at a time.
CREATE OR REPLACE FUNCTION public.judging_bump_revision()
RETURNS VOID
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  UPDATE judging_settings SET revision = revision + 1, updated_at = now() WHERE id = 1;
$$;

-- 12. Internal: gives a team to a group. The group's judges replace the judges who
--     have not scored it. A judge who has scored always stays. Never more than four.
CREATE OR REPLACE FUNCTION public.judging_put_team(p_team_id UUID, p_group_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO judge_team_groups (team_id, group_id) VALUES (p_team_id, p_group_id)
  ON CONFLICT (team_id) DO UPDATE SET group_id = EXCLUDED.group_id;

  DELETE FROM judge_assignments a
  WHERE a.team_id = p_team_id
    AND NOT EXISTS (SELECT 1 FROM judge_scores c WHERE c.team_id = a.team_id AND c.judge_id = a.judge_id)
    AND NOT EXISTS (
      SELECT 1 FROM judge_profiles j WHERE j.id = a.judge_id AND j.is_active AND j.group_id = p_group_id
    );

  INSERT INTO judge_assignments (team_id, judge_id)
  SELECT p_team_id, j.id
  FROM judge_profiles j
  WHERE j.is_active AND j.group_id = p_group_id
    AND NOT EXISTS (SELECT 1 FROM judge_assignments a WHERE a.team_id = p_team_id AND a.judge_id = j.id)
  ORDER BY j.created_at, j.id
  LIMIT greatest(0, 4 - (SELECT count(*) FROM judge_assignments a WHERE a.team_id = p_team_id));
END;
$$;

-- 13. Internal: the best group for a theme. One with judges, then one for exactly
--     this theme, then the one with the fewest teams.
CREATE OR REPLACE FUNCTION public.judging_pick_group(p_theme TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT g.id
  FROM judge_groups g
  WHERE g.theme = p_theme OR g.theme IS NULL
  ORDER BY
    NOT EXISTS (SELECT 1 FROM judge_profiles j WHERE j.group_id = g.id AND j.is_active),
    g.theme IS NULL,
    (SELECT count(*) FROM judge_team_groups t WHERE t.group_id = g.id),
    g.created_at, g.id
  LIMIT 1;
$$;

-- 14. Read path. New submissions get a group here, so allocation needs no clicks.
--     Writes only when a team is still without a group and there is one for it.
CREATE OR REPLACE FUNCTION public.judging_refresh()
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team RECORD;
  v_bumped BOOLEAN := false;
BEGIN
  FOR v_team IN
    SELECT p.team_id, p.theme
    FROM judging_projects p
    WHERE NOT EXISTS (SELECT 1 FROM judge_team_groups t WHERE t.team_id = p.team_id)
      AND EXISTS (SELECT 1 FROM judge_groups g WHERE g.theme = p.theme OR g.theme IS NULL)
    ORDER BY p.submitted_at, p.team_id
  LOOP
    IF NOT v_bumped THEN
      PERFORM judging_bump_revision();
      v_bumped := true;
    END IF;
    -- Another request may have placed it while this one waited for the lock.
    IF NOT EXISTS (SELECT 1 FROM judge_team_groups t WHERE t.team_id = v_team.team_id) THEN
      PERFORM judging_put_team(v_team.team_id, judging_pick_group(v_team.theme));
    END IF;
  END LOOP;

  RETURN judging_board();
END;
$$;

-- 15. A judge saves (or updates) their scores for an assigned team.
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

-- 16. Admin: add a person (p_judge_id NULL) or edit one. Joining a group gives them
--     its teams that have room. Leaving one takes back the teams they have not scored.
CREATE OR REPLACE FUNCTION public.judging_save_person(
  p_judge_id UUID, p_name TEXT, p_email TEXT, p_group_id UUID, p_is_admin BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID := p_judge_id;
  v_email TEXT := NULLIF(lower(btrim(p_email)), '');
  v_old_group UUID;
BEGIN
  PERFORM judging_bump_revision();

  IF EXISTS (SELECT 1 FROM judge_profiles WHERE email = v_email AND id IS DISTINCT FROM v_id) THEN
    RAISE EXCEPTION 'EMAIL_TAKEN';
  END IF;
  IF p_group_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM judge_groups WHERE id = p_group_id) THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;
  IF (
    SELECT count(*) FROM judge_profiles
    WHERE group_id = p_group_id AND is_active AND id IS DISTINCT FROM v_id
  ) >= 4 THEN
    RAISE EXCEPTION 'GROUP_FULL';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO judge_profiles (name, email, group_id, is_admin)
    VALUES (btrim(p_name), v_email, p_group_id, p_is_admin)
    RETURNING id INTO v_id;
  ELSE
    SELECT group_id INTO v_old_group FROM judge_profiles WHERE id = v_id AND is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'JUDGE_NOT_FOUND';
    END IF;
    UPDATE judge_profiles
    SET name = btrim(p_name), email = v_email, group_id = p_group_id, is_admin = p_is_admin
    WHERE id = v_id;
  END IF;

  IF v_old_group IS DISTINCT FROM p_group_id THEN
    DELETE FROM judge_assignments a
    USING judge_team_groups t
    WHERE a.judge_id = v_id AND t.team_id = a.team_id AND t.group_id = v_old_group
      AND NOT EXISTS (SELECT 1 FROM judge_scores c WHERE c.team_id = a.team_id AND c.judge_id = a.judge_id);

    INSERT INTO judge_assignments (team_id, judge_id)
    SELECT t.team_id, v_id
    FROM judge_team_groups t
    WHERE t.group_id = p_group_id
      AND (SELECT count(*) FROM judge_assignments a WHERE a.team_id = t.team_id) < 4
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN judging_board();
END;
$$;

-- 17. Admin: remove or bring back a person. Someone with scores is only hidden, so
--     no score is lost. They come back without a group.
CREATE OR REPLACE FUNCTION public.judging_set_judge_active(p_judge_id UUID, p_active BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();

  IF NOT EXISTS (SELECT 1 FROM judge_profiles WHERE id = p_judge_id) THEN
    RAISE EXCEPTION 'JUDGE_NOT_FOUND';
  END IF;

  IF p_active THEN
    UPDATE judge_profiles SET is_active = true WHERE id = p_judge_id;
  ELSIF EXISTS (SELECT 1 FROM judge_scores WHERE judge_id = p_judge_id) THEN
    UPDATE judge_profiles SET is_active = false, is_admin = false, group_id = NULL WHERE id = p_judge_id;
    DELETE FROM judge_assignments a
    WHERE a.judge_id = p_judge_id
      AND NOT EXISTS (SELECT 1 FROM judge_scores c WHERE c.team_id = a.team_id AND c.judge_id = a.judge_id);
  ELSE
    DELETE FROM judge_profiles WHERE id = p_judge_id;
  END IF;

  RETURN judging_board();
END;
$$;

-- 18. Admin: add a group (p_group_id NULL) or edit one. Teams keep their group.
CREATE OR REPLACE FUNCTION public.judging_save_group(p_group_id UUID, p_name TEXT, p_theme TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();

  IF EXISTS (
    SELECT 1 FROM judge_groups
    WHERE lower(btrim(name)) = lower(btrim(p_name)) AND id IS DISTINCT FROM p_group_id
  ) THEN
    RAISE EXCEPTION 'GROUP_NAME_TAKEN';
  END IF;

  IF p_group_id IS NULL THEN
    INSERT INTO judge_groups (name, theme) VALUES (btrim(p_name), p_theme);
  ELSE
    UPDATE judge_groups SET name = btrim(p_name), theme = p_theme WHERE id = p_group_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'GROUP_NOT_FOUND';
    END IF;
  END IF;

  RETURN judging_refresh();
END;
$$;

-- 19. Admin: delete a group that has no teams. Its judges stay, without a group.
CREATE OR REPLACE FUNCTION public.judging_delete_group(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();
  IF EXISTS (
    SELECT 1 FROM judge_team_groups t JOIN judging_projects p ON p.team_id = t.team_id
    WHERE t.group_id = p_group_id
  ) THEN
    RAISE EXCEPTION 'GROUP_HAS_TEAMS';
  END IF;
  DELETE FROM judge_groups WHERE id = p_group_id;
  RETURN judging_board();
END;
$$;

-- 20. Admin: give one or more teams to a group.
CREATE OR REPLACE FUNCTION public.judging_assign_teams(p_team_ids UUID[], p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team UUID;
BEGIN
  PERFORM judging_bump_revision();
  IF NOT EXISTS (SELECT 1 FROM judge_groups WHERE id = p_group_id) THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;
  FOR v_team IN SELECT p.team_id FROM judging_projects p WHERE p.team_id = ANY (p_team_ids) LOOP
    PERFORM judging_put_team(v_team, p_group_id);
  END LOOP;
  RETURN judging_board();
END;
$$;

-- 21. Admin: choose the exact judges of one team, four at most. Judges who have
--     already scored it must stay in the list.
CREATE OR REPLACE FUNCTION public.judging_set_team_judges(p_team_id UUID, p_judge_ids UUID[])
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();

  IF NOT EXISTS (SELECT 1 FROM judging_projects WHERE team_id = p_team_id) THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND';
  END IF;
  IF (SELECT count(DISTINCT picked) FROM unnest(p_judge_ids) AS picked) > 4 THEN
    RAISE EXCEPTION 'TOO_MANY_JUDGES';
  END IF;
  IF EXISTS (SELECT 1 FROM judge_scores WHERE team_id = p_team_id AND judge_id <> ALL (p_judge_ids)) THEN
    RAISE EXCEPTION 'ALREADY_SCORED';
  END IF;

  DELETE FROM judge_assignments WHERE team_id = p_team_id AND judge_id <> ALL (p_judge_ids);

  IF EXISTS (
    SELECT 1 FROM unnest(p_judge_ids) AS picked
    WHERE NOT EXISTS (SELECT 1 FROM judge_assignments a WHERE a.team_id = p_team_id AND a.judge_id = picked)
      AND NOT EXISTS (SELECT 1 FROM judge_profiles j WHERE j.id = picked AND j.is_active)
  ) THEN
    RAISE EXCEPTION 'JUDGE_NOT_FOUND';
  END IF;

  INSERT INTO judge_assignments (team_id, judge_id)
  SELECT DISTINCT p_team_id, picked FROM unnest(p_judge_ids) AS picked
  ON CONFLICT DO NOTHING;

  RETURN judging_board();
END;
$$;

-- 22. Admin: share teams evenly between groups of the same theme. Moves as few as
--     possible, the latest submissions first, and never a team that has a score.
CREATE OR REPLACE FUNCTION public.judging_even_out()
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_move RECORD;
BEGIN
  PERFORM judging_bump_revision();
  LOOP
    WITH placed AS MATERIALIZED (
      SELECT t.team_id, t.group_id, p.submitted_at
      FROM judge_team_groups t
      JOIN judging_projects p ON p.team_id = t.team_id
    ),
    loads AS (
      SELECT g.id, g.theme, (SELECT count(*) FROM placed x WHERE x.group_id = g.id) AS n
      FROM judge_groups g
      WHERE EXISTS (SELECT 1 FROM judge_profiles j WHERE j.group_id = g.id AND j.is_active)
    )
    SELECT x.team_id, b.id AS to_group
    INTO v_move
    FROM loads a
    JOIN loads b ON b.theme IS NOT DISTINCT FROM a.theme AND a.n - b.n >= 2
    JOIN placed x ON x.group_id = a.id
    WHERE NOT EXISTS (SELECT 1 FROM judge_scores c WHERE c.team_id = x.team_id)
    ORDER BY a.n - b.n DESC, x.submitted_at DESC, x.team_id, b.id
    LIMIT 1;

    EXIT WHEN NOT FOUND;
    PERFORM judging_put_team(v_move.team_id, v_move.to_group);
  END LOOP;
  RETURN judging_board();
END;
$$;

-- 23. One project's full submission, loaded only when a judge opens it.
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

-- 24. Lock everything down: only the portal's server (service role) gets in.
ALTER TABLE public.judging_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_team_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_scores ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_name TEXT;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'judging_settings', 'judge_groups', 'judge_profiles', 'judge_team_groups',
    'judge_assignments', 'judge_scores', 'judging_projects'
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
