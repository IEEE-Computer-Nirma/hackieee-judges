import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Workspace } from "@/components/judge/workspace";
import { currentPerson } from "@/lib/auth";
import { getBoard } from "@/lib/store";
import { buildJudgeView } from "@/lib/views";

export const metadata: Metadata = { title: "Score teams" };

export default async function JudgePage({ params, searchParams }: PageProps<"/judge/[judgeId]">) {
  const { judgeId } = await params;
  const { team } = await searchParams;

  const me = (await currentPerson())?.person;
  if (!me || (me.judgeId !== judgeId && !me.isAdmin)) redirect("/");
  const { board, etag } = await getBoard();
  const view = buildJudgeView(board, judgeId);
  if (!view) notFound();

  return (
    <Workspace
      key={judgeId}
      initial={{ data: view, etag }}
      initialTeamId={typeof team === "string" ? team : null}
      isAdmin={me.isAdmin}
      readOnly={me.judgeId !== judgeId}
    />
  );
}
