import { requireAdmin, serverSecret } from "@/lib/auth";
import { callDb } from "@/lib/db";
import { handle, reply, requireId } from "@/lib/http";
import { decryptPassword } from "@/lib/password";

/** The password a judge was given, for admins only. Asked for one at a time, and never cached. */
export const GET = (request: Request, { params }: RouteContext<"/api/admin/password/[judgeId]">) =>
  handle(async () => {
    await requireAdmin();
    const stored = await callDb<string | null>("judging_read_password", { p_judge_id: requireId((await params).judgeId) });
    return reply(request, { password: stored && decryptPassword(stored, serverSecret()) });
  });
