import { requireTeam } from "@/lib/auth";
import { handle, reply } from "@/lib/http";
import { getRepoTree } from "@/lib/store";

export const GET = (request: Request, { params }: RouteContext<"/api/projects/[teamId]/repo">) =>
  handle(async () => reply(request, await getRepoTree(await requireTeam((await params).teamId))));
