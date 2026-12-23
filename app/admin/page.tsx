import type { Metadata } from "next";
import { Portal } from "@/components/admin/portal";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  return <Portal signInFailed={(await searchParams).error === "signin"} />;
}
