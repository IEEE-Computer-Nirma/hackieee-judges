import { requireTeam } from "@/lib/auth";
import { handle, reply } from "@/lib/http";
import { getProject } from "@/lib/store";

export const GET = (request: Request, { params }: RouteContext<"/api/projects/[teamId]">) =>
  handle(async () => reply(request, await getProject(await requireTeam((await params).teamId))));
