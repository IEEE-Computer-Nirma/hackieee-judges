import { requireTeam } from "@/lib/auth";
import { handle, reply } from "@/lib/http";
import { getSiteStatus } from "@/lib/store";

export const GET = (request: Request, { params }: RouteContext<"/api/projects/[teamId]/site">) =>
  handle(async () => reply(request, await getSiteStatus(await requireTeam((await params).teamId))));
