export const THEMES = ["healthcare", "sustainability", "fintech"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = {
  healthcare: "Healthcare & Accessibility",
  sustainability: "Sustainability & CleanTech",
  fintech: "FinTech & Market Intelligence",
};

export const THEME_SHORT_LABELS: Record<Theme, string> = {
  healthcare: "Healthcare",
  sustainability: "Sustainability",
  fintech: "FinTech",
};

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

export interface Group {
  id: string;
  name: string;
  /** New teams with this theme go here. Null takes teams that match no other group. */
  theme: Theme | null;
}

export interface Judge {
  id: string;
  name: string;
  /** The Google account they sign in with. Without one they can't sign in. */
  email: string | null;
  groupId: string | null;
  /** May open the admin portal here. Organizers of the main site always can. */
  isAdmin: boolean;
  isActive: boolean;
}

/** The light version of a submission, enough for lists. */
export interface ProjectSummary {
  teamId: string;
  teamCode: string;
  teamName: string;
  theme: Theme | null;
  groupId: string | null;
  title: string;
  tagline: string | null;
  submittedAt: string;
  updatedAt: string;
}

/** Everything a team filled in, loaded when a judge opens the project. */
export interface ProjectDetail extends Omit<ProjectSummary, "groupId"> {
  leaderName: string;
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
  updatedAt: string;
}

/** The whole judging state, returned by every judging_* function in the database. */
export interface Board {
  revision: number;
  /** Active accounts on the main site's organizer list. */
  organizers: { email: string; name: string | null }[];
  groups: Group[];
  judges: Judge[];
  projects: ProjectSummary[];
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
