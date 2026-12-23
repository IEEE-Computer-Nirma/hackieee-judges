import { handle, reply, requireId } from "@/lib/http";
import { getRepoTree } from "@/lib/store";

export const GET = (request: Request, { params }: RouteContext<"/api/projects/[teamId]/repo">) =>
  handle(async () => reply(request, await getRepoTree(requireId((await params).teamId))));
