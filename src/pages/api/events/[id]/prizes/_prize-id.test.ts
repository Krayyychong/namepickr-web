import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../../../../lib/test/db.js";
import { tenantScopedDb } from "../../../../../server/db/scoped.js";
import { createTenant } from "../../../../../server/services/tenants.js";
import { findOrCreateUser } from "../../../../../server/services/users.js";
import type { User } from "../../../../../types/db.js";
import { DELETE, PATCH } from "./[prizeId].js";

async function call(
  method: "PATCH" | "DELETE",
  fixture: TestDb,
  eventId: string,
  prizeId: string,
  init: RequestInit,
  overrides: { tenantId?: string; user?: User } = {},
): Promise<Response> {
  const request = new Request(
    `http://localhost/api/events/${eventId}/prizes/${prizeId}`,
    init,
  );
  const handler = method === "PATCH" ? PATCH : DELETE;
  return handler({
    request,
    params: { id: eventId, prizeId },
    locals: {
      env: { ADMIN_TOKEN: "test" },
      db: fixture.db,
      tenantId: overrides.tenantId,
      user: overrides.user,
    },
  } as unknown as Parameters<typeof handler>[0]);
}

async function seed(fixture: TestDb) {
  const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
  const admin = await findOrCreateUser(fixture.db, {
    clerkUserId: "clerk_admin",
    email: "a@example.com",
    tenantId: t.id,
  });
  if (!admin.ok) throw new Error("seed failed");
  const scoped = tenantScopedDb(fixture.db, t.id);
  const ev = await scoped.events.create({
    title: "E",
    columnMapping: null,
    status: "setup",
    entryMode: "weighted",
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    completedAt: null,
  });
  const prize = await scoped.prizes.create(ev.id, {
    name: "Grand Prise",
    description: "typo in the name",
    quantity: 2,
    defaultBatchSize: 1,
  });
  return { tenantId: t.id, user: admin.user, eventId: ev.id, prizeId: prize.id, scoped };
}

describe("PATCH /api/events/[id]/prizes/[prizeId]", () => {
  let fixture: TestDb;
  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("updates one field at a time", async () => {
    const s = await seed(fixture);
    const res = await call(
      "PATCH",
      fixture,
      s.eventId,
      s.prizeId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Grand Prize" }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { name: string; quantity: number } };
    expect(body.data.name).toBe("Grand Prize");
    expect(body.data.quantity).toBe(2);
  });

  it("updates multiple fields", async () => {
    const s = await seed(fixture);
    const res = await call(
      "PATCH",
      fixture,
      s.eventId,
      s.prizeId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quantity: 5, defaultBatchSize: 2 }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { quantity: number; defaultBatchSize: number } };
    expect(body.data.quantity).toBe(5);
    expect(body.data.defaultBatchSize).toBe(2);
  });

  it("returns 400 on empty body", async () => {
    const s = await seed(fixture);
    const res = await call(
      "PATCH",
      fixture,
      s.eventId,
      s.prizeId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(400);
  });

  it("returns 403 for operator role", async () => {
    const s = await seed(fixture);
    const op = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_op",
      email: "o@example.com",
      tenantId: s.tenantId,
    });
    if (!op.ok) throw new Error("seed failed");
    const res = await call(
      "PATCH",
      fixture,
      s.eventId,
      s.prizeId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x" }),
      },
      { tenantId: s.tenantId, user: op.user },
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 when the prize is from another tenant", async () => {
    const s = await seed(fixture);
    const other = await createTenant(fixture.db, { slug: "o", name: "O" });
    const otherAdmin = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_other",
      email: "o@example.com",
      tenantId: other.id,
    });
    if (!otherAdmin.ok) throw new Error("seed failed");
    const res = await call(
      "PATCH",
      fixture,
      s.eventId,
      s.prizeId,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x" }),
      },
      { tenantId: other.id, user: otherAdmin.user },
    );
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/events/[id]/prizes/[prizeId]", () => {
  let fixture: TestDb;
  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("deletes a prize with no draws", async () => {
    const s = await seed(fixture);
    const res = await call(
      "DELETE",
      fixture,
      s.eventId,
      s.prizeId,
      { method: "DELETE" },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(200);
    const list = await s.scoped.prizes.listForEvent(s.eventId);
    expect(list).toHaveLength(0);
  });

  it("returns 409 when the prize already has a draw", async () => {
    const s = await seed(fixture);
    await s.scoped.draws.create({
      id: "01TESTDRAW000000000000",
      eventId: s.eventId,
      prizeId: s.prizeId,
      batchIndex: 0,
      winnerContestantKeys: ["someone"],
      actorUserId: s.user.id,
      drawnAt: new Date(),
    });
    const res = await call(
      "DELETE",
      fixture,
      s.eventId,
      s.prizeId,
      { method: "DELETE" },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("has_draws");
    const list = await s.scoped.prizes.listForEvent(s.eventId);
    expect(list).toHaveLength(1);
  });

  it("returns 403 for operator role", async () => {
    const s = await seed(fixture);
    const op = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_op",
      email: "o@example.com",
      tenantId: s.tenantId,
    });
    if (!op.ok) throw new Error("seed failed");
    const res = await call(
      "DELETE",
      fixture,
      s.eventId,
      s.prizeId,
      { method: "DELETE" },
      { tenantId: s.tenantId, user: op.user },
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 when the prize is from another tenant", async () => {
    const s = await seed(fixture);
    const other = await createTenant(fixture.db, { slug: "o", name: "O" });
    const otherAdmin = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_other",
      email: "o@example.com",
      tenantId: other.id,
    });
    if (!otherAdmin.ok) throw new Error("seed failed");
    const res = await call(
      "DELETE",
      fixture,
      s.eventId,
      s.prizeId,
      { method: "DELETE" },
      { tenantId: other.id, user: otherAdmin.user },
    );
    expect(res.status).toBe(404);
  });
});
