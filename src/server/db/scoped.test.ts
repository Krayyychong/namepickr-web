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

  it("prizes.create auto-assigns incrementing orderIndex per event", async () => {
    const a = await createTenant(fixture.db, { slug: "a", name: "A" });
    const scoped = tenantScopedDb(fixture.db, a.id);
    const ev = await scoped.events.create({
      title: "E",
      columnMapping: null,
      status: "setup",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });

    const p1 = await scoped.prizes.create(ev.id, {
      name: "First",
      description: "",
      quantity: 1,
      defaultBatchSize: 1,
    });
    const p2 = await scoped.prizes.create(ev.id, {
      name: "Second",
      description: "",
      quantity: 2,
      defaultBatchSize: 1,
    });

    expect(p1.orderIndex).toBe(0);
    expect(p2.orderIndex).toBe(1);

    const list = await scoped.prizes.listForEvent(ev.id);
    expect(list.map((p) => p.name)).toEqual(["First", "Second"]);
  });

  it("prizes.listForEvent isolates by tenant", async () => {
    const a = await createTenant(fixture.db, { slug: "a", name: "A" });
    const b = await createTenant(fixture.db, { slug: "b", name: "B" });
    const scopedA = tenantScopedDb(fixture.db, a.id);
    const scopedB = tenantScopedDb(fixture.db, b.id);

    const evA = await scopedA.events.create({
      title: "A Event",
      columnMapping: null,
      status: "setup",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });
    await scopedA.prizes.create(evA.id, {
      name: "A Prize",
      description: "",
      quantity: 1,
      defaultBatchSize: 1,
    });

    const fromB = await scopedB.prizes.listForEvent(evA.id);
    expect(fromB).toHaveLength(0);
  });
});
