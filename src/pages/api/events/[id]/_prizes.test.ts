import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../../../lib/test/db.js";
import { tenantScopedDb } from "../../../../server/db/scoped.js";
import { createTenant } from "../../../../server/services/tenants.js";
import { findOrCreateUser } from "../../../../server/services/users.js";
import type { User } from "../../../../types/db.js";
import { POST } from "./prizes.js";

async function call(
  fixture: TestDb,
  eventId: string,
  init: RequestInit,
  overrides: { tenantId?: string; user?: User } = {},
): Promise<Response> {
  const request = new Request(`http://localhost/api/events/${eventId}/prizes`, init);
  return POST({
    request,
    params: { id: eventId },
    locals: {
      env: { ADMIN_TOKEN: "test" },
      db: fixture.db,
      tenantId: overrides.tenantId,
      user: overrides.user,
    },
  } as unknown as Parameters<typeof POST>[0]);
}

async function seedAdminAndEvent(fixture: TestDb) {
  const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
  const r = await findOrCreateUser(fixture.db, {
    clerkUserId: "clerk_admin",
    email: "a@example.com",
    tenantId: t.id,
  });
  if (!r.ok) throw new Error("seed failed");
  const ev = await tenantScopedDb(fixture.db, t.id).events.create({
    title: "E",
    columnMapping: null,
    status: "setup",
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    completedAt: null,
  });
  return { tenantId: t.id, user: r.user, eventId: ev.id };
}

describe("POST /api/events/[id]/prizes", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("creates a prize on happy path", async () => {
    const seed = await seedAdminAndEvent(fixture);
    const res = await call(
      fixture,
      seed.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "iPhone",
          quantity: 1,
          defaultBatchSize: 1,
        }),
      },
      { tenantId: seed.tenantId, user: seed.user },
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      ok: true;
      data: { name: string; quantity: number; orderIndex: number };
    };
    expect(body.data.name).toBe("iPhone");
    expect(body.data.orderIndex).toBe(0);
  });

  it("returns 401 without user/tenant", async () => {
    const seed = await seedAdminAndEvent(fixture);
    const res = await call(fixture, seed.eventId, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "x", quantity: 1 }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 for operator role", async () => {
    const seed = await seedAdminAndEvent(fixture);
    const op = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_op",
      email: "op@example.com",
      tenantId: seed.tenantId,
    });
    if (!op.ok) throw new Error("seed failed");
    const res = await call(
      fixture,
      seed.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x", quantity: 1 }),
      },
      { tenantId: seed.tenantId, user: op.user },
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 when event belongs to another tenant", async () => {
    const seed = await seedAdminAndEvent(fixture);
    const other = await createTenant(fixture.db, { slug: "other", name: "Other" });
    const otherAdmin = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_other",
      email: "o@example.com",
      tenantId: other.id,
    });
    if (!otherAdmin.ok) throw new Error("seed failed");
    const res = await call(
      fixture,
      seed.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x", quantity: 1 }),
      },
      { tenantId: other.id, user: otherAdmin.user },
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 on missing name", async () => {
    const seed = await seedAdminAndEvent(fixture);
    const res = await call(
      fixture,
      seed.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quantity: 1 }),
      },
      { tenantId: seed.tenantId, user: seed.user },
    );
    expect(res.status).toBe(400);
  });
});
