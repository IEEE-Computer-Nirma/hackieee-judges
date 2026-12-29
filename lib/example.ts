import type { ProjectDetail } from "@/lib/types";

/**
 * The first entry in every judge's list: a real project that opens, scores and saves like a team's
 * submission, so they know the portal before judging starts. It is not in the database, and scores
 * given to it stay in that judge's browser.
 */
export const EXAMPLE: ProjectDetail = {
  teamId: "e8a3b1e0-0000-4000-8000-000000000000",
  teamCode: "EXAMPLE",
  teamName: "Example project",
  leaderName: "Example Leader",
  leaderUniversity: "Example University",
  memberCount: 4,
  title: "Manim",
  tagline: "Explain maths with animations written in code",
  description: `Maths is easier to follow when you can watch it move. But animating a graph or an equation by hand takes hours in a video editor, and one small change means starting over.

Manim lets you write the animation as a short Python script. You describe the shapes, equations and movements, and it renders a precise video. Change one number, run it again, and the whole scene updates.

To try it, watch the demo video first, then open the website to see lessons made with it. In the repository, start with example_scenes.py.

This example uses Manim, the open-source tool behind the 3Blue1Brown videos. It is not a HackIEEE submission.`,
  techStack: "Python, OpenGL, NumPy, FFmpeg, LaTeX",
  githubUrl: "https://github.com/3b1b/manim",
  youtubeUrl: "https://www.youtube.com/watch?v=rbu7Zu5X1zI",
  liveDemoUrl: "https://www.3blue1brown.com/",
  submittedAt: "2027-01-01T00:00:00Z",
  updatedAt: "1",
};
