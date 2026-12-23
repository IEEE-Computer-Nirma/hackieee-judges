import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Workspace } from "@/components/judge/workspace";
import { getBoard } from "@/lib/store";
import { buildJudgeView } from "@/lib/views";

export const metadata: Metadata = { title: "Score teams" };

export default async function JudgePage({ params, searchParams }: PageProps<"/judge/[judgeId]">) {
  const { judgeId } = await params;
  const { team } = await searchParams;
  if (!z.guid().safeParse(judgeId).success) notFound();

  const { board, etag } = await getBoard();
  const view = buildJudgeView(board, judgeId);
  if (!view) notFound();

  return <Workspace key={judgeId} initial={{ data: view, etag }} initialTeamId={typeof team === "string" ? team : null} />;
}
