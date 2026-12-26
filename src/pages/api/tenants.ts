import type { APIRoute } from "astro";

import { CreateTenantSchema, createTenant } from "../../server/services/tenants.js";

export const prerender = false;

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  const token = request.headers.get("x-admin-token");
  if (!locals.env.ADMIN_TOKEN || token !== locals.env.ADMIN_TOKEN) {
    return json(
      { ok: false, error: { code: "unauthorized", message: "Invalid admin token" } },
      401,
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

  const parsed = CreateTenantSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { ok: false, error: { code: "validation_failed", message: parsed.error.message } },
      400,
    );
  }

  try {
    const tenant = await createTenant(locals.db, parsed.data);
    return json({ ok: true, data: tenant }, 201);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return json(
        { ok: false, error: { code: "slug_taken", message: "Tenant slug already exists" } },
        409,
      );
    }
    const msg = err instanceof Error ? err.message : "unknown";
    return json(
      { ok: false, error: { code: "server_error", message: msg } },
      500,
    );
  }
};

function isUniqueConstraintError(err: unknown): boolean {
  const parts: string[] = [];
  const visited = new Set<unknown>();
  let cursor: unknown = err;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    if (cursor instanceof Error) {
      parts.push(cursor.message);
      cursor = (cursor as { cause?: unknown }).cause;
    } else {
      parts.push(String(cursor));
      break;
    }
  }
  const combined = parts.join(" | ").toLowerCase();
  return combined.includes("unique") || combined.includes("sqlite_constraint");
}
