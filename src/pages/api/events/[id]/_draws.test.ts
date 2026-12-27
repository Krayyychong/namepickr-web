import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../../../lib/test/db.js";
import { auditLogs, draws } from "../../../../server/db/schema.js";
import { tenantScopedDb } from "../../../../server/db/scoped.js";
import { createTenant } from "../../../../server/services/tenants.js";
import { findOrCreateUser } from "../../../../server/services/users.js";
import type { User } from "../../../../types/db.js";
import { POST } from "./draws.js";

async function call(
  fixture: TestDb,
  eventId: string,
  init: RequestInit,
  overrides: { tenantId?: string; user?: User } = {},
): Promise<Response> {
  const request = new Request(`http://localhost/api/events/${eventId}/draws`, init);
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

async function seedReadyEvent(fixture: TestDb) {
  const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
  const admin = await findOrCreateUser(fixture.db, {
    clerkUserId: "clerk_admin",
    email: "a@example.com",
    tenantId: t.id,
  });
  if (!admin.ok) throw new Error("seed failed");
  const scoped = tenantScopedDb(fixture.db, t.id);
  const ev = await scoped.events.create({
    title: "Live Draw",
    columnMapping: null,
    status: "setup",
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    completedAt: null,
  });
  await scoped.prizes.create(ev.id, {
    name: "Grand",
    description: "",
    quantity: 2,
    defaultBatchSize: 1,
  });
  await scoped.participants.addRows(
    ev.id,
    [{ Name: "Alice" }, { Name: "Bob" }, { Name: "Carol" }],
    {
      nameColumn: "Name",
      identityColumns: ["Name"],
      displaySuffix: { kind: "none" },
    },
  );
  return { tenantId: t.id, user: admin.user, eventId: ev.id };
}

describe("POST /api/events/[id]/draws", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("draws one winner and persists Draw + AuditLog + marks the contestant won", async () => {
    const s = await seedReadyEvent(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ batchSize: 1 }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: {
        winners: { contestantKey: string }[];
        currentBatchIndex: number;
        drawId: string;
      };
    };
    expect(body.data.winners).toHaveLength(1);
    expect(body.data.currentBatchIndex).toBe(1);

    const [draw] = await fixture.db
      .select()
      .from(draws)
      .where(eq(draws.id, body.data.drawId))
      .all();
    expect(draw.winnerContestantKeys).toHaveLength(1);
    expect(draw.actorUserId).toBe(s.user.id);

    const [log] = await fixture.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.drawId, body.data.drawId))
      .all();
    expect(log.poolHash).toMatch(/^[0-9a-f]{64}$/);
    expect(log.randomSource).toBe("crypto.getRandomValues");
  });

  it("advances to next prize when the current prize is fully drawn", async () => {
    const s = await seedReadyEvent(fixture);
    const scoped = tenantScopedDb(fixture.db, s.tenantId);
    await scoped.prizes.create(s.eventId, {
      name: "Second",
      description: "",
      quantity: 1,
      defaultBatchSize: 1,
    });

    const r1 = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ batchSize: 2 }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    const body1 = (await r1.json()) as { data: { currentPrizeIndex: number; prizeComplete: boolean } };
    expect(body1.data.prizeComplete).toBe(true);
    expect(body1.data.currentPrizeIndex).toBe(1);
  });

  it("operator role can draw", async () => {
    const s = await seedReadyEvent(fixture);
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
        body: JSON.stringify({ batchSize: 1 }),
      },
      { tenantId: s.tenantId, user: op.user },
    );
    expect(res.status).toBe(201);
  });

  it("returns 401 without user/tenant", async () => {
    const s = await seedReadyEvent(fixture);
    const res = await call(fixture, s.eventId, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ batchSize: 1 }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 404 when event belongs to another tenant", async () => {
    const s = await seedReadyEvent(fixture);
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
        body: JSON.stringify({ batchSize: 1 }),
      },
      { tenantId: other.id, user: otherAdmin.user },
    );
    expect(res.status).toBe(404);
  });

  it("returns 409 when event has no participants", async () => {
    const t = await createTenant(fixture.db, { slug: "x", name: "X" });
    const admin = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_x",
      email: "x@example.com",
      tenantId: t.id,
    });
    if (!admin.ok) throw new Error("seed failed");
    const scoped = tenantScopedDb(fixture.db, t.id);
    const ev = await scoped.events.create({
      title: "Empty",
      columnMapping: null,
      status: "setup",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });
    await scoped.prizes.create(ev.id, {
      name: "P",
      description: "",
      quantity: 1,
      defaultBatchSize: 1,
    });
    const res = await call(
      fixture,
      ev.id,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ batchSize: 1 }),
      },
      { tenantId: t.id, user: admin.user },
    );
    expect(res.status).toBe(409);
  });
});
