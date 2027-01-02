-- ==============================================================================
-- HackIEEE 2027: Judges Portal schema
-- ==============================================================================
-- Run in: Supabase Dashboard -> SQL Editor -> New Query -> Paste & Run
-- (the same Supabase project as hack.ieeenirma.org).
--
-- Safe to run again, and it upgrades every earlier version of this portal in place.
-- If another judging system uses the same names, it stops without changing anything.
-- It only creates judging_* and judge_* objects. It reads the main site's tables
-- (teams, tracks, project_submissions, admin_users) and never writes to them.
-- ==============================================================================

-- 0. Stop before changing anything if a table or function with one of our names belongs to
--    another judging system. Ours has every column in `needs`, and none outside `knows`.
DO $$
DECLARE
  v_clashes TEXT;
BEGIN
  WITH ours (name, needs, knows) AS (VALUES
    ('judging_settings', '{id,revision,updated_at}'::text[], '{judges_per_team}'::text[]),
    ('judge_profiles', '{id,name,is_active,created_at}',
      '{theme,group_id,email,is_admin,password,password_hash,password_set_at,login_tries,login_since}'),
    ('judge_assignments', '{team_id,judge_id,assigned_at}',
      '{technology,design,business,presentation,inspiration,review,total,scored_at}'),
    ('judge_scores', '{team_id,judge_id,technology,design,business,presentation,inspiration,total,created_at,updated_at}', '{}'),
    ('judge_groups', '{id,name,theme,created_at}', '{}'),
    ('judge_team_groups', '{team_id,group_id}', '{}'),
    ('judging_removed_submissions', '{team_id,removed_at}', '{}')
  ), found AS (
    SELECT c.relname::text AS name, array_agg(a.attname::text) AS cols
    FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relnamespace = 'public'::regnamespace
    GROUP BY c.oid, c.relname
  )
  SELECT string_agg(clash, ', ') INTO v_clashes FROM (
    SELECT o.name AS clash FROM ours o JOIN found f USING (name)
    WHERE NOT (f.cols @> o.needs AND f.cols <@ (o.needs || o.knows))
    UNION ALL
    SELECT p.proname || '()' FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('judging_board', 'judging_project', 'judging_state', 'judging_submit_score', 'judging_save_person',
                        'judging_save_judge', 'judging_allocate', 'judging_fill', 'judging_password', 'judging_refresh')
      AND to_regclass('public.judge_profiles') IS NULL
  ) c;

  IF v_clashes IS NOT NULL THEN
    RAISE EXCEPTION 'STOPPED, nothing was changed. Another judging system already uses: %', v_clashes
    USING DETAIL = (
      SELECT COALESCE(string_agg(format('%s (%s)', t.relname, t.cols), E'\n'), 'No judging tables.') FROM (
        SELECT c.relname, string_agg(a.attname, ', ' ORDER BY a.attnum) AS cols
        FROM pg_class c
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v') AND c.relname ~ '^(judge|judges|judging)(_|$)'
        GROUP BY c.oid, c.relname ORDER BY c.relname
      ) t
    );
  END IF;
END $$;

-- 1. Start clean: earlier versions had other functions and views. Only this portal's own
--    are listed, because other judging_* functions in the database belong to someone else.
DO $$
DECLARE
  v_name TEXT;
BEGIN
  FOR v_name IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (ARRAY[
      'judging_allocate', 'judging_assign_teams', 'judging_board', 'judging_bump_revision', 'judging_delete_group',
      'judging_even_out', 'judging_fill', 'judging_find_admin', 'judging_move_team', 'judging_password',
      'judging_pick_group', 'judging_project', 'judging_put_team', 'judging_read_password', 'judging_refresh', 'judging_save_group',
      'judging_save_judge', 'judging_save_person', 'judging_set_judge_active', 'judging_set_judges_per_team',
      'judging_set_submission_allowed', 'judging_set_team_judges', 'judging_state', 'judging_submit_score', 'judging_sync_assignments'
    ])
  LOOP
    EXECUTE format('DROP FUNCTION %s', v_name);
  END LOOP;
END $$;

DROP VIEW IF EXISTS public.judging_projects, public.judging_teams;

-- 2. Settings (one row). `revision` goes up on every judging change; the app
--    uses it to decide which cached copy of the board is newer.
CREATE TABLE IF NOT EXISTS public.judging_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  revision BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.judging_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3. People. They sign in with this email, through Google or with a password an admin
--    gave them. The portal's server encrypts it, so it can't be read in this table, and only
--    judging_password and judging_read_password return it.
--    `is_admin` opens the admin portal here, and gives no rights on the main site.
CREATE TABLE IF NOT EXISTS public.judge_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE public.judge_profiles
  ADD COLUMN IF NOT EXISTS email TEXT CHECK (email = lower(btrim(email))),
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password TEXT,
  ADD COLUMN IF NOT EXISTS password_set_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS login_tries INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS login_since TIMESTAMPTZ;

-- Passwords used to be hashed, which nobody can look up again. Those need setting once more.
ALTER TABLE public.judge_profiles DROP COLUMN IF EXISTS password_hash;
UPDATE public.judge_profiles SET password_set_at = NULL WHERE password IS NULL AND password_set_at IS NOT NULL;

DROP INDEX IF EXISTS public.idx_judge_profiles_active_name;
CREATE UNIQUE INDEX IF NOT EXISTS idx_judge_profiles_email ON public.judge_profiles (email);

-- 4. Which judges score a team, and their scores: five criteria, 0-5 each, and a review,
--    empty until the judge saves them. Only scores from before reviews can lack one.
--    An admin picks the judges, before or after the team submits.
CREATE TABLE IF NOT EXISTS public.judge_assignments (
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  judge_id UUID NOT NULL REFERENCES public.judge_profiles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (team_id, judge_id)
);

ALTER TABLE public.judge_assignments
  ADD COLUMN IF NOT EXISTS technology SMALLINT CHECK (technology BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS design SMALLINT CHECK (design BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS business SMALLINT CHECK (business BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS presentation SMALLINT CHECK (presentation BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS inspiration SMALLINT CHECK (inspiration BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS review TEXT CHECK (char_length(btrim(review)) > 0),
  ADD COLUMN IF NOT EXISTS scored_at TIMESTAMPTZ;
ALTER TABLE public.judge_assignments
  ADD COLUMN IF NOT EXISTS total SMALLINT GENERATED ALWAYS AS
    (technology + design + business + presentation + inspiration) STORED,
  DROP CONSTRAINT IF EXISTS judge_assignments_all_or_none,
  ADD CONSTRAINT judge_assignments_all_or_none
    CHECK (num_nulls(technology, design, business, presentation, inspiration, scored_at) IN (0, 6)
      AND (review IS NULL OR scored_at IS NOT NULL));
-- An earlier version of this file put a dash where there was no review.
UPDATE public.judge_assignments SET review = NULL WHERE review = '-';

-- 5. Upgrade from earlier versions. Scores had their own table and move into the one above.
--    They went from 0 to 10 once: only those are halved. Judges and teams were divided by
--    theme, which is gone; who judges what stays. Placeholder judges nobody filled in go
--    too. Does nothing on a new install or a second run.
DO $$
DECLARE
  v_points NUMERIC;
BEGIN
  IF to_regclass('public.judge_scores') IS NULL THEN
    RETURN;
  END IF;
  SELECT CASE WHEN bool_or(pg_get_constraintdef(oid) LIKE '%<= 10%') THEN 2 ELSE 1 END INTO v_points
  FROM pg_constraint WHERE conrelid = 'public.judge_scores'::regclass AND contype = 'c';

  INSERT INTO public.judge_assignments
    (team_id, judge_id, technology, design, business, presentation, inspiration, scored_at)
  SELECT team_id, judge_id, round(technology / v_points), round(design / v_points), round(business / v_points),
    round(presentation / v_points), round(inspiration / v_points), updated_at
  FROM public.judge_scores
  ON CONFLICT (team_id, judge_id) DO UPDATE SET
    technology = EXCLUDED.technology, design = EXCLUDED.design, business = EXCLUDED.business,
    presentation = EXCLUDED.presentation, inspiration = EXCLUDED.inspiration, scored_at = EXCLUDED.scored_at;
  DROP TABLE public.judge_scores;
END $$;

DROP INDEX IF EXISTS public.idx_judge_assignments_judge;
ALTER TABLE public.judging_settings DROP COLUMN IF EXISTS judges_per_team;
ALTER TABLE public.judge_profiles
  DROP COLUMN IF EXISTS theme,
  DROP COLUMN IF EXISTS group_id;
DROP TABLE IF EXISTS public.judge_team_groups;
DROP TABLE IF EXISTS public.judge_groups;

DELETE FROM public.judge_profiles j
WHERE j.email IS NULL
  AND j.name ~* '^(healthcare|sustainability|fintech) judge [1-3]$'
  AND NOT EXISTS (SELECT 1 FROM public.judge_assignments a WHERE a.judge_id = j.id AND a.scored_at IS NOT NULL);

-- Submissions an admin removed from judging. Kept separate so the main site's table is never written.
CREATE TABLE IF NOT EXISTS public.judging_removed_submissions (
  team_id UUID PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
  removed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 6. Every SWE team, with its submission if there is one: submitted_at is empty until then.
--    ML teams submit on Kaggle and are not judged here.
CREATE VIEW public.judging_teams
WITH (security_invoker = true) AS
SELECT
  t.id AS team_id,
  t.team_code,
  t.name AS team_name,
  t.leader_name,
  t.leader_university,
  t.member_count,
  ps.project_title,
  ps.tagline,
  ps.description,
  ps.tech_stack,
  ps.github_url,
  ps.youtube_url,
  NULLIF(btrim(ps.live_demo_url), '') AS live_demo_url,
  ps.submitted_at,
  ps.updated_at
FROM public.teams t
LEFT JOIN public.project_submissions ps ON ps.team_id = t.id
LEFT JOIN public.tracks tr ON tr.id = COALESCE(ps.track_id, t.track_id)
WHERE lower(COALESCE(ps.track_slug, tr.slug, split_part(t.track_preference, '/', 1))) = 'swe';

-- 7. The whole board as one JSON document: one query fills the cache for everyone.
CREATE OR REPLACE FUNCTION public.judging_state()
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH listed AS MATERIALIZED (
    SELECT t.team_id, t.team_code, t.team_name, t.leader_name, t.project_title, t.tagline, t.submitted_at, t.updated_at
    FROM judging_teams t
  )
  SELECT jsonb_build_object(
    'revision', s.revision,
    'organizers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('email', lower(btrim(a.email)), 'name', a.full_name) ORDER BY a.email)
      FROM admin_users a
      WHERE a.is_active
    ), '[]'::jsonb),
    'judges', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', j.id, 'name', j.name, 'email', j.email, 'isAdmin', j.is_admin, 'isActive', j.is_active,
        'passwordSetAt', floor(extract(epoch FROM j.password_set_at) * 1000)
      ) ORDER BY j.created_at, j.id)
      FROM judge_profiles j
    ), '[]'::jsonb),
    'projects', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'teamId', p.team_id, 'teamCode', p.team_code, 'teamName', p.team_name, 'leaderName', p.leader_name,
        'title', p.project_title, 'tagline', p.tagline,
        'submittedAt', p.submitted_at, 'updatedAt', p.updated_at,
        'isRemoved', EXISTS (SELECT 1 FROM judging_removed_submissions r WHERE r.team_id = p.team_id)
      ) ORDER BY p.submitted_at, p.team_id)
      FROM listed p
      WHERE p.submitted_at IS NOT NULL
    ), '[]'::jsonb),
    'waiting', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'teamId', w.team_id, 'teamCode', w.team_code, 'teamName', w.team_name, 'leaderName', w.leader_name
      ) ORDER BY lower(w.team_name), w.team_id)
      FROM listed w
      WHERE w.submitted_at IS NULL
    ), '[]'::jsonb),
    'assignments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('teamId', a.team_id, 'judgeId', a.judge_id)
        ORDER BY a.assigned_at, a.team_id, a.judge_id)
      FROM judge_assignments a
      WHERE a.team_id IN (SELECT l.team_id FROM listed l)
    ), '[]'::jsonb),
    'scores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'teamId', a.team_id, 'judgeId', a.judge_id,
        'technology', a.technology, 'design', a.design, 'business', a.business,
        'presentation', a.presentation, 'inspiration', a.inspiration,
        'total', a.total, 'review', a.review, 'updatedAt', a.scored_at
      ) ORDER BY a.scored_at, a.team_id, a.judge_id)
      FROM judge_assignments a
      WHERE a.scored_at IS NOT NULL
        AND a.team_id IN (SELECT l.team_id FROM listed l WHERE l.submitted_at IS NOT NULL)
    ), '[]'::jsonb)
  )
  FROM judging_settings s
  WHERE s.id = 1;
$$;

-- 8. Every change starts here. It also locks the row, so changes run one at a time.
CREATE OR REPLACE FUNCTION public.judging_bump_revision()
RETURNS VOID
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  UPDATE judging_settings SET revision = revision + 1, updated_at = now() WHERE id = 1;
$$;

-- 9. Admin: put one judge on a team or take them off. Four judges at most, and a
--    judge who has scored it stays, so no score is lost.
CREATE OR REPLACE FUNCTION public.judging_allocate(p_team_id UUID, p_judge_id UUID, p_on BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();

  IF NOT EXISTS (SELECT 1 FROM judging_teams WHERE team_id = p_team_id) THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND';
  END IF;

  IF NOT p_on THEN
    IF EXISTS (SELECT 1 FROM judge_assignments WHERE team_id = p_team_id AND judge_id = p_judge_id AND scored_at IS NOT NULL) THEN
      RAISE EXCEPTION 'ALREADY_SCORED';
    END IF;
    DELETE FROM judge_assignments WHERE team_id = p_team_id AND judge_id = p_judge_id;
  ELSIF NOT EXISTS (SELECT 1 FROM judge_assignments WHERE team_id = p_team_id AND judge_id = p_judge_id) THEN
    IF NOT EXISTS (SELECT 1 FROM judge_profiles WHERE id = p_judge_id AND is_active) THEN
      RAISE EXCEPTION 'JUDGE_NOT_FOUND';
    END IF;
    IF (SELECT count(*) FROM judge_assignments WHERE team_id = p_team_id) >= 4 THEN
      RAISE EXCEPTION 'TOO_MANY_JUDGES';
    END IF;
    INSERT INTO judge_assignments (team_id, judge_id) VALUES (p_team_id, p_judge_id);
  END IF;

  RETURN judging_state();
END;
$$;

-- 10. Admin: bring every submission up to three judges, always picking whoever has the
--     fewest to score. Only adds. People with the Admin role are skipped. Ties are broken by a
--     hash, so the same three judges don't end up together on every submission.
CREATE OR REPLACE FUNCTION public.judging_fill()
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team UUID;
BEGIN
  PERFORM judging_bump_revision();
  FOR v_team IN
    SELECT t.team_id FROM judging_teams t
    WHERE t.submitted_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM judging_removed_submissions r WHERE r.team_id = t.team_id)
    ORDER BY t.submitted_at, t.team_id
  LOOP
    INSERT INTO judge_assignments (team_id, judge_id)
    SELECT v_team, j.id
    FROM judge_profiles j
    WHERE j.is_active AND NOT j.is_admin
      AND NOT EXISTS (SELECT 1 FROM judge_assignments a WHERE a.team_id = v_team AND a.judge_id = j.id)
    ORDER BY (
      SELECT count(*) FROM judge_assignments a
      WHERE a.judge_id = j.id AND a.team_id IN (
        SELECT t.team_id FROM judging_teams t
        WHERE t.submitted_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM judging_removed_submissions r WHERE r.team_id = t.team_id)
      )
    ), md5(v_team::text || j.id::text)
    LIMIT greatest(0, 3 - (SELECT count(*) FROM judge_assignments a WHERE a.team_id = v_team));
  END LOOP;
  RETURN judging_state();
END;
$$;

-- 11. A judge saves (or updates) their scores and review for an assigned team.
CREATE OR REPLACE FUNCTION public.judging_submit_score(
  p_judge_id UUID,
  p_team_id UUID,
  p_technology INT,
  p_design INT,
  p_business INT,
  p_presentation INT,
  p_inspiration INT,
  p_review TEXT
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
  IF NOT EXISTS (SELECT 1 FROM judging_teams WHERE team_id = p_team_id AND submitted_at IS NOT NULL)
     OR EXISTS (SELECT 1 FROM judging_removed_submissions WHERE team_id = p_team_id) THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND';
  END IF;
  IF NULLIF(btrim(p_review), '') IS NULL THEN
    RAISE EXCEPTION 'REVIEW_REQUIRED';
  END IF;

  UPDATE judge_assignments SET
    technology = p_technology, design = p_design, business = p_business,
    presentation = p_presentation, inspiration = p_inspiration,
    review = btrim(p_review), scored_at = now()
  WHERE team_id = p_team_id AND judge_id = p_judge_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_ASSIGNED';
  END IF;

  RETURN judging_state();
END;
$$;

-- 12. Admin: add a person (p_judge_id NULL) or edit one. A NULL password keeps the old one.
CREATE OR REPLACE FUNCTION public.judging_save_person(
  p_judge_id UUID, p_name TEXT, p_email TEXT, p_is_admin BOOLEAN, p_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email TEXT := NULLIF(lower(btrim(p_email)), '');
BEGIN
  PERFORM judging_bump_revision();

  IF EXISTS (SELECT 1 FROM judge_profiles WHERE email = v_email AND id IS DISTINCT FROM p_judge_id) THEN
    RAISE EXCEPTION 'EMAIL_TAKEN';
  END IF;

  IF p_judge_id IS NULL THEN
    INSERT INTO judge_profiles (name, email, is_admin, password, password_set_at)
    VALUES (btrim(p_name), v_email, p_is_admin, p_password, CASE WHEN p_password IS NOT NULL THEN clock_timestamp() END);
  ELSE
    UPDATE judge_profiles
    SET name = btrim(p_name), email = v_email, is_admin = p_is_admin,
        password = COALESCE(p_password, password),
        password_set_at = CASE WHEN p_password IS NULL THEN password_set_at ELSE clock_timestamp() END,
        login_tries = CASE WHEN p_password IS NULL THEN login_tries ELSE 0 END
    WHERE id = p_judge_id AND is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'JUDGE_NOT_FOUND';
    END IF;
  END IF;

  RETURN judging_state();
END;
$$;

-- 13. Admin: remove or bring back a person. Their unscored submissions are taken away.
--     Someone with scores is only hidden, so no score is lost.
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
  ELSE
    DELETE FROM judge_assignments WHERE judge_id = p_judge_id AND scored_at IS NULL;
    IF EXISTS (SELECT 1 FROM judge_assignments WHERE judge_id = p_judge_id) THEN
      UPDATE judge_profiles SET is_active = false, is_admin = false WHERE id = p_judge_id;
    ELSE
      DELETE FROM judge_profiles WHERE id = p_judge_id;
    END IF;
  END IF;

  RETURN judging_state();
END;
$$;

-- 13b. Admin: remove a submission from judging, or allow it again.
CREATE OR REPLACE FUNCTION public.judging_set_submission_allowed(p_team_id UUID, p_allowed BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM judging_bump_revision();

  IF NOT EXISTS (SELECT 1 FROM judging_teams WHERE team_id = p_team_id AND submitted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND';
  END IF;

  IF p_allowed THEN
    DELETE FROM judging_removed_submissions WHERE team_id = p_team_id;
  ELSE
    INSERT INTO judging_removed_submissions (team_id) VALUES (p_team_id) ON CONFLICT (team_id) DO NOTHING;
  END IF;

  RETURN judging_state();
END;
$$;

-- 14. One project's full submission, loaded only when a judge opens it.
CREATE OR REPLACE FUNCTION public.judging_project(p_team_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'teamId', p.team_id, 'teamCode', p.team_code, 'teamName', p.team_name,
    'leaderName', p.leader_name, 'leaderUniversity', p.leader_university,
    'memberCount', p.member_count,
    'title', p.project_title, 'tagline', p.tagline, 'description', p.description,
    'techStack', p.tech_stack, 'githubUrl', p.github_url, 'youtubeUrl', p.youtube_url,
    'liveDemoUrl', p.live_demo_url, 'submittedAt', p.submitted_at, 'updatedAt', p.updated_at
  )
  FROM judging_teams p
  WHERE p.team_id = p_team_id AND p.submitted_at IS NOT NULL;
$$;

-- 15. Password sign-in: the password to compare with, or NULL for an unknown email. Counts the
--     tries, and holds it back after ten in ten minutes, so nobody can keep guessing.
CREATE OR REPLACE FUNCTION public.judging_password(p_email TEXT)
RETURNS JSONB
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  UPDATE judge_profiles SET
    login_tries = CASE WHEN login_since > now() - interval '10 minutes' THEN login_tries + 1 ELSE 1 END,
    login_since = CASE WHEN login_since > now() - interval '10 minutes' THEN login_since ELSE now() END
  WHERE email = lower(btrim(p_email)) AND is_active AND password IS NOT NULL
  RETURNING jsonb_build_object(
    'judgeId', id,
    'setAt', floor(extract(epoch FROM password_set_at) * 1000),
    'password', CASE WHEN login_tries <= 10 THEN password END
  );
$$;

-- 16. Admin: look up the password a judge was given.
CREATE OR REPLACE FUNCTION public.judging_read_password(p_judge_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT password FROM judge_profiles WHERE id = p_judge_id;
$$;

-- 17. Lock everything down: only the portal's server (service role) gets in.
ALTER TABLE public.judging_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judging_removed_submissions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_name TEXT;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'judging_settings', 'judge_profiles', 'judge_assignments', 'judging_removed_submissions', 'judging_teams'
  ] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v_name);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', v_name);
  END LOOP;

  FOR v_name IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (ARRAY[
      'judging_allocate', 'judging_bump_revision', 'judging_fill', 'judging_password', 'judging_project',
      'judging_read_password', 'judging_save_person', 'judging_set_judge_active', 'judging_set_submission_allowed',
      'judging_state', 'judging_submit_score'
    ])
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_name);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_name);
  END LOOP;
END $$;

-- Make the new functions visible to the API straight away.
NOTIFY pgrst, 'reload schema';
