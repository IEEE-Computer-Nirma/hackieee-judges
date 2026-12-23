import { handle, reply, requireId } from "@/lib/http";
import { getSiteStatus } from "@/lib/store";

export const GET = (request: Request, { params }: RouteContext<"/api/projects/[teamId]/site">) =>
  handle(async () => reply(request, await getSiteStatus(requireId((await params).teamId))));
