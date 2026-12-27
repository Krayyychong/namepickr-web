import type { APIRoute } from "astro";
import { z } from "zod";

import { tenantScopedDb } from "../../server/db/scoped.js";

export const prerender = false;

const CreateEventSchema = z.object({
  title: z.string().min(1).max(200),
  entryMode: z.enum(["weighted", "uniform"]).optional().default("weighted"),
});

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user || !locals.tenantId) {
    return json(
      { ok: false, error: { code: "unauthorized", message: "Must be signed in to a tenant" } },
      401,
    );
  }
  if (locals.user.role !== "admin") {
    return json(
      { ok: false, error: { code: "forbidden", message: "Only admins can create events" } },
      403,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(
      { ok: false, error: { code: "invalid_json", message: "Body is not valid JSON" } },
      400,
    );
  }

  const parsed = CreateEventSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { ok: false, error: { code: "validation_failed", message: parsed.error.message } },
      400,
    );
  }

  const event = await tenantScopedDb(locals.db, locals.tenantId).events.create({
    title: parsed.data.title,
    columnMapping: null,
    status: "setup",
    entryMode: parsed.data.entryMode,
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    completedAt: null,
  });
  return json({ ok: true, data: event }, 201);
};
