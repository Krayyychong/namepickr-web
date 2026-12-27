import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../lib/test/db.js";
import { createTenant } from "../../server/services/tenants.js";
import { findOrCreateUser } from "../../server/services/users.js";
import type { User } from "../../types/db.js";
import { POST } from "./events.js";

async function call(
  fixture: TestDb,
  init: RequestInit,
  overrides: { tenantId?: string; user?: User } = {},
): Promise<Response> {
  const request = new Request("http://localhost/api/events", init);
  return POST({
    request,
    locals: {
      env: { ADMIN_TOKEN: "test" },
      db: fixture.db,
      tenantId: overrides.tenantId,
      user: overrides.user,
    },
  } as unknown as Parameters<typeof POST>[0]);
}

async function seedAdmin(
  fixture: TestDb,
): Promise<{ tenantId: string; user: User }> {
  const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
  const r = await findOrCreateUser(fixture.db, {
    clerkUserId: "clerk_admin",
    email: "admin@example.com",
    tenantId: t.id,
  });
  if (!r.ok) throw new Error("seed failed");
  return { tenantId: t.id, user: r.user };
}

describe("POST /api/events", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("creates an event scoped to the tenant", async () => {
    const seed = await seedAdmin(fixture);
    const res = await call(
      fixture,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Q4 Roadshow" }),
      },
      seed,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      ok: true;
      data: { title: string; tenantId: string };
    };
    expect(body.data.title).toBe("Q4 Roadshow");
    expect(body.data.tenantId).toBe(seed.tenantId);
  });

  it("returns 401 when no user or tenant is on locals", async () => {
    const res = await call(fixture, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "x" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 when the user is not an admin", async () => {
    const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
    await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_admin",
      email: "admin@example.com",
      tenantId: t.id,
    });
    const operator = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_operator",
      email: "op@example.com",
      tenantId: t.id,
    });
    if (!operator.ok) throw new Error("seed failed");
    const res = await call(
      fixture,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "x" }),
      },
      { tenantId: t.id, user: operator.user },
    );
    expect(res.status).toBe(403);
  });

  it("returns 400 on invalid title", async () => {
    const seed = await seedAdmin(fixture);
    const res = await call(
      fixture,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "" }),
      },
      seed,
    );
    expect(res.status).toBe(400);
  });
});
