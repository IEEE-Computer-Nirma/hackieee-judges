import { z } from "zod";
import type { CachedBoard } from "@/lib/cache";
import { AppError } from "@/lib/errors";
import { handle, readBody, reply, requireId } from "@/lib/http";
import { getBoard, writeBoard } from "@/lib/store";
import { MAX_PER_CRITERION, MIN_PER_CRITERION } from "@/lib/types";
import { buildJudgeView } from "@/lib/views";

type Context = RouteContext<"/api/judge/[judgeId]">;

const SCORE_RULE = `Score all five criteria from ${MIN_PER_CRITERION} to ${MAX_PER_CRITERION}.`;
const points = z.int(SCORE_RULE).min(MIN_PER_CRITERION, SCORE_RULE).max(MAX_PER_CRITERION, SCORE_RULE);
const scoreSchema = z.object({
  teamId: z.guid(),
  scores: z.object(
    { technology: points, design: points, business: points, presentation: points, inspiration: points },
    SCORE_RULE
  ),
});

function view(request: Request, { board, etag }: CachedBoard, judgeId: string) {
  const data = buildJudgeView(board, judgeId);
  if (!data) throw new AppError("This judge is no longer on the panel. Go back and pick your name again.", 404);
  return reply(request, data, etag);
}

export const GET = (request: Request, { params }: Context) =>
  handle(async () => {
    const judgeId = requireId((await params).judgeId);
    return view(request, await getBoard(), judgeId);
  });

export const POST = (request: Request, { params }: Context) =>
  handle(async () => {
    const judgeId = requireId((await params).judgeId);
    const { teamId, scores } = await readBody(request, scoreSchema);
    const saved = await writeBoard("judging_submit_score", {
      p_judge_id: judgeId,
      p_team_id: teamId,
      p_technology: scores.technology,
      p_design: scores.design,
      p_business: scores.business,
      p_presentation: scores.presentation,
      p_inspiration: scores.inspiration,
    });
    return view(request, saved, judgeId);
  });
