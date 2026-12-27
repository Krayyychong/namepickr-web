import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ColumnMapping } from "../../../../lib/picker/types.js";
import { makeTestDb, type TestDb } from "../../../../lib/test/db.js";
import { tenantScopedDb } from "../../../../server/db/scoped.js";
import { createTenant } from "../../../../server/services/tenants.js";
import { findOrCreateUser } from "../../../../server/services/users.js";
import type { User } from "../../../../types/db.js";
import { POST } from "./participants.js";

const NAMES_ONLY_MAPPING: ColumnMapping = {
  nameColumn: "Name",
  identityColumns: ["Name"],
  displaySuffix: { kind: "none" },
};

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

function namesBody(names: string[]) {
  return JSON.stringify({
    columnMapping: NAMES_ONLY_MAPPING,
    rows: names.map((n) => ({ Name: n })),
  });
}

describe("POST /api/events/[id]/participants", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("adds rows and returns counts", async () => {
    const s = await seed(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: namesBody(["Alice", "Bob", "Carol"]),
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

  it("dedupes by identity-column composite key (two John Tans with different IC remain distinct)", async () => {
    const s = await seed(fixture);
    const mapping: ColumnMapping = {
      nameColumn: "Name",
      identityColumns: ["Name", "IC"],
      displaySuffix: { kind: "last4", column: "IC" },
    };
    await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          columnMapping: mapping,
          rows: [
            { Name: "John Tan", IC: "900101-14-1111" },
            { Name: "John Tan", IC: "920505-10-2222" },
            { Name: "John Tan", IC: "900101-14-1111" }, // same as first → dedupe
          ],
        }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    const counts = await tenantScopedDb(fixture.db, s.tenantId).participants.countsForEvent(
      s.eventId,
    );
    expect(counts.contestants).toBe(2);
    expect(counts.entries).toBe(3);
  });

  it("persists event.columnMapping after upload", async () => {
    const s = await seed(fixture);
    const mapping: ColumnMapping = {
      nameColumn: "Name",
      identityColumns: ["Name", "IC"],
      displaySuffix: { kind: "last4", column: "IC" },
    };
    await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          columnMapping: mapping,
          rows: [{ Name: "Alice", IC: "900101-14-1234" }],
        }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    const ev = await tenantScopedDb(fixture.db, s.tenantId).events.get(s.eventId);
    expect(ev?.columnMapping).toEqual(mapping);
  });

  it("returns 400 when nameColumn is not included in identityColumns", async () => {
    const s = await seed(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          columnMapping: {
            nameColumn: "Name",
            identityColumns: ["IC"],
            displaySuffix: { kind: "none" },
          },
          rows: [{ Name: "Alice", IC: "1234" }],
        }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(400);
  });

  it("returns 401 without user/tenant", async () => {
    const s = await seed(fixture);
    const res = await call(fixture, s.eventId, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: namesBody(["Alice"]),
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
        body: namesBody(["Alice"]),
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
        body: namesBody(["Alice"]),
      },
      { tenantId: other.id, user: otherAdmin.user },
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 on empty rows", async () => {
    const s = await seed(fixture);
    const res = await call(
      fixture,
      s.eventId,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          columnMapping: NAMES_ONLY_MAPPING,
          rows: [],
        }),
      },
      { tenantId: s.tenantId, user: s.user },
    );
    expect(res.status).toBe(400);
  });
});
