import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../../../lib/test/db.js";
import { tenantScopedDb } from "../../../../server/db/scoped.js";
import { createTenant } from "../../../../server/services/tenants.js";
import { findOrCreateUser } from "../../../../server/services/users.js";
import type { User } from "../../../../types/db.js";
import { POST } from "./participants.js";

async function call(
  fixture: TestDb,
  eventId: string,
  init: RequestInit,
  overrides: { tenantId?: string; user?: User } = {},
): Promise<Response> {
  const request = new Request(
    `http://localhost/api/events/${eventId}/participants`,
    init,
  );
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
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    completedAt: null,
  });
  return { tenantId: t.id, user: r.user, eventId: ev.id };
}

describe("POST /api/events/[id]/participants", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("adds names and returns counts", async () => {
    const s = await seed(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ names: ["Alice", "Bob", "Carol"] }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: { addedContestants: number; addedEntries: number };
    };
    expect(body.data.addedContestants).toBe(3);
    expect(body.data.addedEntries).toBe(3);
  });

  it("repeats of the same name create one contestant with multiple entries (weighted draw)", async () => {
    const s = await seed(fixture);
    await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ names: ["Alice", "alice", "ALICE", "Bob"] }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    const counts = await tenantScopedDb(fixture.db, s.tenantId).participants.countsForEvent(
      s.eventId,
    );
    expect(counts.contestants).toBe(2);
    expect(counts.entries).toBe(4);
  });

  it("second upload of an existing name adds entries without duplicating contestant", async () => {
    const s = await seed(fixture);
    const scoped = tenantScopedDb(fixture.db, s.tenantId);
    await scoped.participants.addNames(s.eventId, ["Alice"]);
    await scoped.participants.addNames(s.eventId, ["alice", "Bob"]);
    const counts = await scoped.participants.countsForEvent(s.eventId);
    expect(counts.contestants).toBe(2);
    expect(counts.entries).toBe(3);
  });

  it("returns 401 without user/tenant", async () => {
    const s = await seed(fixture);
    const res = await call(fixture, s.eventId, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ names: ["Alice"] }),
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
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ names: ["Alice"] }),
      },
      { tenantId: s.tenantId, user: op.user },
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 when event belongs to another tenant", async () => {
    const s = await seed(fixture);
    const other = await createTenant(fixture.db, { slug: "other", name: "Other" });
    const otherAdmin = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_other",
      email: "o@example.com",
      tenantId: other.id,
    });
    if (!otherAdmin.ok) throw new Error("seed failed");
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ names: ["Alice"] }),
      },
      { tenantId: other.id, user: otherAdmin.user },
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 on empty name list", async () => {
    const s = await seed(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ names: [] }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(400);
  });
});
