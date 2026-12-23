import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import type { CachedBoard } from "@/lib/cache";
import { handle, readBody, reply } from "@/lib/http";
import { getBoard, writeBoard } from "@/lib/store";
import { THEMES, type AdminUser } from "@/lib/types";
import type { AdminView } from "@/lib/views";

const name = z.string().trim().min(2, "Enter the judge's name.").max(80, "Keep the name under 80 characters.");
const theme = z.enum(THEMES, "Pick a theme.");

const COUNT_RULE = "Choose between 1 and 10 judges per team.";

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("addJudge"), name, theme }),
  z.object({ type: z.literal("editJudge"), judgeId: z.guid(), name, theme }),
  z.object({ type: z.literal("setJudgeActive"), judgeId: z.guid(), active: z.boolean() }),
  z.object({ type: z.literal("moveTeam"), teamId: z.guid(), fromJudgeId: z.guid(), toJudgeId: z.guid() }),
  z.object({ type: z.literal("setJudgesPerTeam"), count: z.int(COUNT_RULE).min(1, COUNT_RULE).max(10, COUNT_RULE) }),
  z.object({ type: z.literal("evenOut") }),
]);

export type AdminAction = z.infer<typeof actionSchema>;

function view(request: Request, admin: AdminUser, { board, etag }: CachedBoard) {
  const data: AdminView = { revision: board.revision, admin, board };
  return reply(request, data, etag);
}

function run(action: AdminAction) {
  switch (action.type) {
    case "addJudge":
      return writeBoard("judging_save_judge", { p_judge_id: null, p_name: action.name, p_theme: action.theme });
    case "editJudge":
      return writeBoard("judging_save_judge", { p_judge_id: action.judgeId, p_name: action.name, p_theme: action.theme });
    case "setJudgeActive":
      return writeBoard("judging_set_judge_active", { p_judge_id: action.judgeId, p_active: action.active });
    case "moveTeam":
      return writeBoard("judging_move_team", {
        p_team_id: action.teamId, p_from_judge: action.fromJudgeId, p_to_judge: action.toJudgeId,
      });
    case "setJudgesPerTeam":
      return writeBoard("judging_set_judges_per_team", { p_count: action.count });
    case "evenOut":
      return writeBoard("judging_even_out", {});
  }
}

export const GET = (request: Request) =>
  handle(async () => {
    const admin = await requireAdmin();
    return view(request, admin, await getBoard());
  });

export const POST = (request: Request) =>
  handle(async () => {
    const admin = await requireAdmin();
    return view(request, admin, await run(await readBody(request, actionSchema)));
  });
