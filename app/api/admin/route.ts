import { z } from "zod";
import { requireAdmin, serverSecret } from "@/lib/auth";
import type { CachedBoard } from "@/lib/cache";
import { handle, readBody, reply } from "@/lib/http";
import { encryptPassword } from "@/lib/password";
import { getBoard, writeBoard } from "@/lib/store";
import type { Person } from "@/lib/types";
import { findPerson, type AdminView } from "@/lib/views";

const personSchema = z
  .object({
    type: z.literal("savePerson"),
    judgeId: z.guid().nullable(),
    name: z.string().trim().min(2, "Enter their name.").max(80, "Keep the name under 80 characters."),
    email: z.union([z.literal(""), z.email("That email doesn't look right.")], "That email doesn't look right."),
    isAdmin: z.boolean(),
    /** Empty keeps the one they have. */
    password: z.string().max(200).refine((p) => !p || p.length >= 8, "Use at least 8 characters for the password."),
  })
  .refine((p) => p.email || !p.isAdmin, "An admin needs an email to sign in with.")
  .refine((p) => p.email || !p.password, "Add their email too. They sign in with both.");

const actionSchema = z.discriminatedUnion("type", [
  personSchema,
  z.object({ type: z.literal("setJudgeActive"), judgeId: z.guid(), active: z.boolean() }),
  z.object({ type: z.literal("allocate"), teamId: z.guid(), judgeId: z.guid(), on: z.boolean() }),
  z.object({ type: z.literal("setSubmissionAllowed"), teamId: z.guid(), allowed: z.boolean() }),
  z.object({ type: z.literal("fill") }),
]);

export type AdminAction = z.infer<typeof actionSchema>;

function view(request: Request, me: Person, { board, etag }: CachedBoard) {
  // Read again from this board: the change may have been to this person's own role.
  const data: AdminView = { revision: board.revision, me: findPerson(board, me.email) ?? me, board };
  return reply(request, data, etag);
}

async function run(action: AdminAction) {
  switch (action.type) {
    case "savePerson":
      return writeBoard("judging_save_person", {
        p_judge_id: action.judgeId, p_name: action.name, p_email: action.email, p_is_admin: action.isAdmin,
        p_password: action.password ? encryptPassword(action.password, serverSecret()) : null,
      });
    case "setJudgeActive":
      return writeBoard("judging_set_judge_active", { p_judge_id: action.judgeId, p_active: action.active });
    case "allocate":
      return writeBoard("judging_allocate", { p_team_id: action.teamId, p_judge_id: action.judgeId, p_on: action.on });
    case "setSubmissionAllowed":
      return writeBoard("judging_set_submission_allowed", { p_team_id: action.teamId, p_allowed: action.allowed });
    case "fill":
      return writeBoard("judging_fill", {});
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
