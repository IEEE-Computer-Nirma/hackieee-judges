import { z } from "zod";
import { requirePerson } from "@/lib/auth";
import type { CachedBoard } from "@/lib/cache";
import { AppError } from "@/lib/errors";
import { handle, readBody, reply, requireId } from "@/lib/http";
import { getBoard, writeBoard } from "@/lib/store";
import { MAX_PER_CRITERION, MAX_REVIEW, MIN_REVIEW } from "@/lib/types";
import { buildJudgeView } from "@/lib/views";

type Context = RouteContext<"/api/judge/[judgeId]">;

const SCORE_RULE = `Score all five criteria from 0 to ${MAX_PER_CRITERION}.`;
const points = z.int(SCORE_RULE).min(0, SCORE_RULE).max(MAX_PER_CRITERION, SCORE_RULE);
const scoreSchema = z.object({
  teamId: z.guid(),
  scores: z.object(
    { technology: points, design: points, business: points, presentation: points, inspiration: points },
    SCORE_RULE
  ),
  review: z.string().trim().min(MIN_REVIEW, `Write a review of at least ${MIN_REVIEW} characters.`).max(MAX_REVIEW, "Review is too long."),
});

function view(request: Request, { board, etag }: CachedBoard, judgeId: string) {
  const data = buildJudgeView(board, judgeId);
  if (!data) throw new AppError("This judge is no longer on the panel.", 404);
  return reply(request, data, etag);
}

/** Judges see their own panel. Admins can look at anyone's. */
export const GET = (request: Request, { params }: Context) =>
  handle(async () => {
    const judgeId = requireId((await params).judgeId);
    const me = await requirePerson();
    if (me.judgeId !== judgeId && !me.isAdmin) throw new AppError("That's another judge's panel.", 403);
    return view(request, await getBoard(), judgeId);
  });

/** Nobody can score for someone else, admins included. */
export const POST = (request: Request, { params }: Context) =>
  handle(async () => {
    const judgeId = requireId((await params).judgeId);
    const me = await requirePerson();
    if (me.judgeId !== judgeId) throw new AppError("You can only save your own scores.", 403);
    const { teamId, scores, review } = await readBody(request, scoreSchema);
    const saved = await writeBoard("judging_submit_score", {
      p_judge_id: judgeId,
      p_team_id: teamId,
      p_technology: scores.technology,
      p_design: scores.design,
      p_business: scores.business,
      p_presentation: scores.presentation,
      p_inspiration: scores.inspiration,
      p_review: review,
    });
    return view(request, saved, judgeId);
  });
