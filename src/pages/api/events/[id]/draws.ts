import type { APIRoute } from "astro";
import { z } from "zod";

import { tenantScopedDb } from "../../../../server/db/scoped.js";
import { executeDraw } from "../../../../server/services/draws.js";

export const prerender = false;

const DrawSchema = z.object({
  batchSize: z.number().int().min(1).max(100),
});

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const POST: APIRoute = async ({ request, params, locals }) => {
  if (!locals.user || !locals.tenantId) {
    return json(
      { ok: false, error: { code: "unauthorized", message: "Must be signed in to a tenant" } },
      401,
    );
  }
  if (locals.user.role !== "admin" && locals.user.role !== "operator") {
    return json(
      { ok: false, error: { code: "forbidden", message: "Not allowed to draw" } },
      403,
    );
  }

  const eventId = params.id;
  if (!eventId) {
    return json(
      { ok: false, error: { code: "bad_request", message: "Missing event id" } },
      400,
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

  const parsed = DrawSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { ok: false, error: { code: "validation_failed", message: parsed.error.message } },
      400,
    );
  }

  const scoped = tenantScopedDb(locals.db, locals.tenantId);
  const result = await executeDraw(scoped, locals.user, eventId, parsed.data.batchSize);
  if (!result.ok) {
    const statusByCode: Record<typeof result.code, number> = {
      event_not_found: 404,
      no_current_prize: 409,
      no_participants: 409,
    };
    return json(
      { ok: false, error: { code: result.code, message: result.code } },
      statusByCode[result.code],
    );
  }

  return json({ ok: true, data: result }, 201);
};
