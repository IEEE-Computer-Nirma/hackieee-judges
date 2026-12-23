import { handle, reply, requireId } from "@/lib/http";
import { getProject } from "@/lib/store";

export const GET = (request: Request, { params }: RouteContext<"/api/projects/[teamId]">) =>
  handle(async () => reply(request, await getProject(requireId((await params).teamId))));
