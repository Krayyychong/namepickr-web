import type { APIRoute } from "astro";
import { z } from "zod";

import { tenantScopedDb } from "../../../../../server/db/scoped.js";

export const prerender = false;

const UpdatePrizeSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(500).optional(),
    quantity: z.number().int().min(1).max(10000).optional(),
    defaultBatchSize: z.number().int().min(1).max(100).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "at least one field required");

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function guard(
  locals: { user?: { role: string }; tenantId?: string; db: unknown },
  eventId: string | undefined,
  prizeId: string | undefined,
) {
  const user = (locals as { user?: { role: string } }).user;
  const tenantId = (locals as { tenantId?: string }).tenantId;
  if (!user || !tenantId) {
    return { fail: json({ ok: false, error: { code: "unauthorized", message: "Must be signed in" } }, 401) };
  }
  if (user.role !== "admin") {
    return { fail: json({ ok: false, error: { code: "forbidden", message: "Admins only" } }, 403) };
  }
  if (!eventId || !prizeId) {
    return { fail: json({ ok: false, error: { code: "bad_request", message: "Missing id" } }, 400) };
  }
  return { fail: null, tenantId, user };
}

export const PATCH: APIRoute = async ({ request, params, locals }) => {
  const g = await guard(locals, params.id, params.prizeId);
  if (g.fail) return g.fail;

  const scoped = tenantScopedDb(locals.db, g.tenantId);
  const event = await scoped.events.get(params.id!);
  if (!event) {
    return json({ ok: false, error: { code: "not_found", message: "Event not found" } }, 404);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: { code: "invalid_json", message: "Body is not JSON" } }, 400);
  }
  const parsed = UpdatePrizeSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { ok: false, error: { code: "validation_failed", message: parsed.error.message } },
      400,
    );
  }

  const row = await scoped.prizes.update(params.prizeId!, parsed.data);
  if (!row) {
    return json({ ok: false, error: { code: "not_found", message: "Prize not found" } }, 404);
  }
  return json({ ok: true, data: row }, 200);
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  const g = await guard(locals, params.id, params.prizeId);
  if (g.fail) return g.fail;

  const scoped = tenantScopedDb(locals.db, g.tenantId);
  const event = await scoped.events.get(params.id!);
  if (!event) {
    return json({ ok: false, error: { code: "not_found", message: "Event not found" } }, 404);
  }

  const result = await scoped.prizes.delete(params.prizeId!);
  if (!result.ok) {
    if (result.reason === "has_draws") {
      return json(
        {
          ok: false,
          error: {
            code: "has_draws",
            message: "Cannot delete a prize that already has draws. Create a new event if you need to change this.",
          },
        },
        409,
      );
    }
    return json(
      { ok: false, error: { code: result.reason, message: "Prize not found" } },
      404,
    );
  }
  return json({ ok: true }, 200);
};
