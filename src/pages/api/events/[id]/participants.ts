import type { APIRoute } from "astro";
import { z } from "zod";

import type { Row } from "../../../../lib/picker/types.js";
import { tenantScopedDb } from "../../../../server/db/scoped.js";

export const prerender = false;

const DisplaySuffixSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("last4"), column: z.string().min(1) }),
  z.object({ kind: z.literal("full"), column: z.string().min(1) }),
  z.object({ kind: z.literal("column"), column: z.string().min(1) }),
]);

const ColumnMappingSchema = z.object({
  nameColumn: z.string().min(1),
  identityColumns: z.array(z.string().min(1)).min(1),
  displaySuffix: DisplaySuffixSchema,
});

const AddParticipantsSchema = z.object({
  columnMapping: ColumnMappingSchema,
  rows: z
    .array(z.record(z.string(), z.unknown()))
    .min(1)
    .max(50000),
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
      { ok: false, error: { code: "forbidden", message: "Only admins can add participants" } },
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

  const parsed = AddParticipantsSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { ok: false, error: { code: "validation_failed", message: parsed.error.message } },
      400,
    );
  }

  const { columnMapping, rows } = parsed.data;
  if (!columnMapping.identityColumns.includes(columnMapping.nameColumn)) {
    return json(
      {
        ok: false,
        error: {
          code: "validation_failed",
          message: "nameColumn must be included in identityColumns",
        },
      },
      400,
    );
  }

  try {
    const result = await scoped.participants.addRows(
      eventId,
      rows as Row[],
      columnMapping,
    );
    return json({ ok: true, data: result }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    return json(
      { ok: false, error: { code: "server_error", message } },
      500,
    );
  }
};
