import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../../../lib/test/db.js";
import { tenantScopedDb } from "../../../../server/db/scoped.js";
import { createTenant } from "../../../../server/services/tenants.js";
import { findOrCreateUser } from "../../../../server/services/users.js";
import type { User } from "../../../../types/db.js";
import { PATCH } from "./entry-mode.js";

async function call(
  fixture: TestDb,
  eventId: string,
  init: RequestInit,
  overrides: { tenantId?: string; user?: User } = {},
): Promise<Response> {
  const request = new Request(
    `http://localhost/api/events/${eventId}/entry-mode`,
    init,
  );
  return PATCH({
    request,
    params: { id: eventId },
    locals: {
      env: { ADMIN_TOKEN: "test" },
      db: fixture.db,
      tenantId: overrides.tenantId,
      user: overrides.user,
    },
  } as unknown as Parameters<typeof PATCH>[0]);
}

async function seed(fixture: TestDb) {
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
    entryMode: "weighted",
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    completedAt: null,
  });
  return { tenantId: t.id, user: r.user, eventId: ev.id };
}

describe("PATCH /api/events/[id]/entry-mode", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("flips weighted → uniform and persists", async () => {
    const s = await seed(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ entryMode: "uniform" }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(200);
    const ev = await tenantScopedDb(fixture.db, s.tenantId).events.get(s.eventId);
    expect(ev?.entryMode).toBe("uniform");
  });

  it("returns 401 without user/tenant", async () => {
    const s = await seed(fixture);
    const res = await call(fixture, s.eventId, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ entryMode: "uniform" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 for operator role", async () => {
    const s = await seed(fixture);
    const op = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_op",
      email: "op@example.com",
      tenantId: s.tenantId,
    });
    if (!op.ok) throw new Error("seed failed");
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ entryMode: "uniform" }),
      },
      { tenantId: s.tenantId, user: op.user },
    );
    expect(res.status).toBe(403);
  });

  it("returns 400 on invalid value", async () => {
    const s = await seed(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ entryMode: "bogus" }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(400);
  });
});
