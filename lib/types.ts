export const CRITERIA = [
  { key: "technology", label: "Technology", hint: "Engineering skill and code quality" },
  { key: "design", label: "Design", hint: "Aesthetics, interaction and user interface" },
  { key: "business", label: "Business", hint: "Meets a real customer need and could become a business" },
  { key: "presentation", label: "Presentation", hint: "Clear written and spoken explanation in the video demo" },
  { key: "inspiration", label: "Inspiration", hint: "How much you love the idea and are excited by it" },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]["key"];
export type ScoreValues = Record<CriterionKey, number>;

export const MAX_PER_CRITERION = 5;
export const MAX_TOTAL = CRITERIA.length * MAX_PER_CRITERION;

/** The database refuses a fifth judge. Fewer than three is allowed, but the admin portal warns. */
export const MAX_JUDGES = 4;
export const MIN_JUDGES = 3;

/**
 * From the main site: teams submit on 2 and 3 January 2027, judging is on the 4th. All in IST.
 * Shown to people, not enforced: the main site opens and closes submissions.
 */
export const DATES = { submitting: "2 and 3 January", deadline: "3 January, 11:59 PM IST", judging: "4 January" };

export interface Judge {
  id: string;
  name: string;
  /** What they sign in with, through Google or with their password. Without one they can't. */
  email: string | null;
  /** May open the admin portal here. Organizers of the main site always can. */
  isAdmin: boolean;
  isActive: boolean;
  /** When an admin last set their password, in milliseconds. Null when they only have Google. */
  passwordSetAt: number | null;
}

export interface Team {
  teamId: string;
  teamCode: string;
  teamName: string;
  leaderName: string;
}

/** The light version of a submission, enough for lists. */
export interface ProjectSummary extends Team {
  title: string;
  tagline: string | null;
  submittedAt: string;
  updatedAt: string;
}

/** Everything a team filled in, loaded when a judge opens the project. */
export interface ProjectDetail extends ProjectSummary {
  leaderUniversity: string;
  memberCount: number;
  description: string;
  techStack: string;
  githubUrl: string;
  youtubeUrl: string;
  liveDemoUrl: string | null;
}

export interface Assignment {
  teamId: string;
  judgeId: string;
}

export interface Score extends Assignment, ScoreValues {
  total: number;
  review: string;
  updatedAt: string;
}

/** The whole judging state, returned by every judging_* function in the database. */
export interface Board {
  revision: number;
  /** Active accounts on the main site's organizer list. */
  organizers: { email: string; name: string | null }[];
  judges: Judge[];
  /** SWE teams that have submitted, in the order they did. */
  projects: ProjectSummary[];
  /** SWE teams that have not submitted yet, by name. */
  waiting: Team[];
  assignments: Assignment[];
  scores: Score[];
}

/** Someone who is signed in, and what the board says they may do. */
export interface Person {
  email: string;
  name: string;
  isAdmin: boolean;
  judgeId: string | null;
}
