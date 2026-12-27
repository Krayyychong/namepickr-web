import type { APIRoute } from "astro";
import { z } from "zod";

import { tenantScopedDb } from "../../../../server/db/scoped.js";

export const prerender = false;

const CreatePrizeSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(500).default(""),
  quantity: z.number().int().min(1).max(10000),
  defaultBatchSize: z.number().int().min(1).max(100).default(1),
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
  if (locals.user.role !== "admin") {
    return json(
      { ok: false, error: { code: "forbidden", message: "Only admins can add prizes" } },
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

  const scoped = tenantScopedDb(locals.db, locals.tenantId);
  const event = await scoped.events.get(eventId);
  if (!event) {
    return json(
      { ok: false, error: { code: "not_found", message: "Event not found" } },
      404,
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

  const parsed = CreatePrizeSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { ok: false, error: { code: "validation_failed", message: parsed.error.message } },
      400,
    );
  }

  const prize = await scoped.prizes.create(eventId, parsed.data);
  return json({ ok: true, data: prize }, 201);
};
