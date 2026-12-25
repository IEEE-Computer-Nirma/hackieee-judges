import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Portal } from "@/components/admin/portal";
import { currentPerson } from "@/lib/auth";
import { getBoard } from "@/lib/store";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const me = (await currentPerson())?.person;
  if (!me?.isAdmin) redirect("/");
  const { board, etag } = await getBoard();
  return <Portal initial={{ data: { revision: board.revision, me, board }, etag }} initialView={(await searchParams).view} />;
}
