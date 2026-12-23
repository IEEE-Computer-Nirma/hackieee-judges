import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";

const HEADERS = { "Cache-Control": "private, no-store" };

/** JSON reply. With an etag, a poll that already has this version gets an empty 304. */
export function reply(request: Request, data: unknown, etag?: string): Response {
  if (!etag) return Response.json(data, { headers: HEADERS });
  const headers = { ...HEADERS, ETag: `"${etag}"` };
  if (request.headers.get("if-none-match") === `"${etag}"`) return new Response(null, { status: 304, headers });
  return Response.json(data, { headers });
}

/** Runs a handler and turns failures into a JSON message. Details of unexpected ones stay in the log. */
export async function handle(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AppError) {
      return Response.json({ error: error.message }, { status: error.status, headers: HEADERS });
    }
    console.error("[api]", error);
    return Response.json({ error: "Something went wrong on our side. Try again in a moment." }, { status: 500, headers: HEADERS });
  }
}

export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new AppError(parsed.error.issues[0]?.message ?? "That request wasn't valid.", 400);
  return parsed.data;
}

export function requireId(value: string): string {
  if (!z.guid().safeParse(value).success) throw new AppError("Not found.", 404);
  return value;
}
