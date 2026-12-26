import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../lib/test/db.js";
import { createTenant } from "../services/tenants.js";
import { tenantScopedDb } from "./scoped.js";

describe("tenantScopedDb", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });

  afterEach(async () => {
    await fixture.close();
  });

  it("isolates events: tenant A cannot see tenant B's events", async () => {
    const a = await createTenant(fixture.db, { slug: "a", name: "A" });
    const b = await createTenant(fixture.db, { slug: "b", name: "B" });

    const scopedA = tenantScopedDb(fixture.db, a.id);
    const scopedB = tenantScopedDb(fixture.db, b.id);

    await scopedA.events.create({
      title: "A Event",
      columnMapping: null,
      status: "setup",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });
    await scopedB.events.create({
      title: "B Event",
      columnMapping: null,
      status: "setup",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });

    const eventsA = await scopedA.events.list();
    const eventsB = await scopedB.events.list();

    expect(eventsA).toHaveLength(1);
    expect(eventsA[0].title).toBe("A Event");
    expect(eventsA[0].tenantId).toBe(a.id);
    expect(eventsB).toHaveLength(1);
    expect(eventsB[0].title).toBe("B Event");
    expect(eventsB[0].tenantId).toBe(b.id);
  });

  it("get returns undefined when querying another tenant's event by id", async () => {
    const a = await createTenant(fixture.db, { slug: "a", name: "A" });
    const b = await createTenant(fixture.db, { slug: "b", name: "B" });

    const scopedA = tenantScopedDb(fixture.db, a.id);
    const scopedB = tenantScopedDb(fixture.db, b.id);

    const created = await scopedA.events.create({
      title: "A Event",
      columnMapping: null,
      status: "setup",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });

    const fromA = await scopedA.events.get(created.id);
    const fromB = await scopedB.events.get(created.id);

    expect(fromA?.id).toBe(created.id);
    expect(fromB).toBeUndefined();
  });
});
