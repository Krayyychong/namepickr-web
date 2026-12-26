import { env as cfEnv } from "cloudflare:workers";
import type { APIRoute } from "astro";

import { getDb } from "../../server/db/index.js";
import { CreateTenantSchema, createTenant } from "../../server/services/tenants.js";

export const prerender = false;

interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
}

const env = cfEnv as unknown as Env;

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get("x-admin-token");
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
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

  const db = getDb(env.DB);
  try {
    const tenant = await createTenant(db, parsed.data);
    return json({ ok: true, data: tenant }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    if (msg.toLowerCase().includes("unique")) {
      return json(
        { ok: false, error: { code: "slug_taken", message: "Tenant slug already exists" } },
        409,
      );
    }
    return json(
      { ok: false, error: { code: "server_error", message: msg } },
      500,
    );
  }
};
