-- Local stand-in for the main site's tables: only the columns the portal reads.
-- Used by the tests and by `npm run dev` without keys. Never run this on Supabase.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE TYPE public.dev_track_theme AS ENUM ('healthcare', 'sustainability', 'fintech');

CREATE TABLE public.tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL
);
INSERT INTO public.tracks (slug, name) VALUES ('ml', 'Machine Learning'), ('swe', 'Software Engineering');

CREATE TABLE public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  track_id UUID REFERENCES public.tracks(id) ON DELETE SET NULL,
  track_preference TEXT,
  dev_theme public.dev_track_theme,
  leader_name TEXT NOT NULL,
  leader_university TEXT NOT NULL,
  member_count INT NOT NULL DEFAULT 1
);

CREATE TABLE public.project_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID UNIQUE NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  track_id UUID REFERENCES public.tracks(id) ON DELETE SET NULL,
  track_slug TEXT,
  project_title TEXT NOT NULL,
  tagline TEXT,
  description TEXT NOT NULL,
  tech_stack TEXT NOT NULL DEFAULT '',
  github_url TEXT NOT NULL,
  youtube_url TEXT NOT NULL,
  live_demo_url TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'organizer',
  is_active BOOLEAN NOT NULL DEFAULT true
);
