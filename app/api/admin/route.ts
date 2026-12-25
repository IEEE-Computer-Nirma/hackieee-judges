import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import type { CachedBoard } from "@/lib/cache";
import { handle, readBody, reply } from "@/lib/http";
import { getBoard, writeBoard } from "@/lib/store";
import { MAX_JUDGES, THEMES, type Person } from "@/lib/types";
import { findPerson, type AdminView } from "@/lib/views";

const personSchema = z
  .object({
    type: z.literal("savePerson"),
    judgeId: z.guid().nullable(),
    name: z.string().trim().min(2, "Enter their name.").max(80, "Keep the name under 80 characters."),
    email: z.union([z.literal(""), z.email("That email doesn't look right.")], "That email doesn't look right."),
    groupId: z.guid().nullable(),
    isAdmin: z.boolean(),
  })
  .refine((p) => p.email || !p.isAdmin, "An admin needs an email to sign in with.");

const actionSchema = z.discriminatedUnion("type", [
  personSchema,
  z.object({ type: z.literal("setJudgeActive"), judgeId: z.guid(), active: z.boolean() }),
  z.object({
    type: z.literal("saveGroup"),
    groupId: z.guid().nullable(),
    name: z.string().trim().min(2, "Enter a name for the group.").max(60, "Keep the name under 60 characters."),
    theme: z.enum(THEMES).nullable(),
  }),
  z.object({ type: z.literal("deleteGroup"), groupId: z.guid() }),
  z.object({ type: z.literal("assignTeams"), teamIds: z.array(z.guid()).min(1).max(1000), groupId: z.guid() }),
  z.object({
    type: z.literal("setTeamJudges"),
    teamId: z.guid(),
    judgeIds: z.array(z.guid()).min(1, "Pick at least one judge.").max(MAX_JUDGES, `A team can have ${MAX_JUDGES} judges at most.`),
  }),
  z.object({ type: z.literal("evenOut") }),
]);

export type AdminAction = z.infer<typeof actionSchema>;

function view(request: Request, me: Person, { board, etag }: CachedBoard) {
  // Read again from this board: the change may have been to this person's own role.
  const data: AdminView = { revision: board.revision, me: findPerson(board, me.email) ?? me, board };
  return reply(request, data, etag);
}

function run(action: AdminAction) {
  switch (action.type) {
    case "savePerson":
      return writeBoard("judging_save_person", {
        p_judge_id: action.judgeId, p_name: action.name, p_email: action.email,
        p_group_id: action.groupId, p_is_admin: action.isAdmin,
      });
    case "setJudgeActive":
      return writeBoard("judging_set_judge_active", { p_judge_id: action.judgeId, p_active: action.active });
    case "saveGroup":
      return writeBoard("judging_save_group", { p_group_id: action.groupId, p_name: action.name, p_theme: action.theme });
    case "deleteGroup":
      return writeBoard("judging_delete_group", { p_group_id: action.groupId });
    case "assignTeams":
      return writeBoard("judging_assign_teams", { p_team_ids: action.teamIds, p_group_id: action.groupId });
    case "setTeamJudges":
      return writeBoard("judging_set_team_judges", { p_team_id: action.teamId, p_judge_ids: action.judgeIds });
    case "evenOut":
      return writeBoard("judging_even_out", {});
  }
}

export const GET = (request: Request) =>
  handle(async () => {
    const me = await requireAdmin();
    return view(request, me, await getBoard());
  });

export const POST = (request: Request) =>
  handle(async () => {
    const me = await requireAdmin();
    return view(request, me, await run(await readBody(request, actionSchema)));
  });
