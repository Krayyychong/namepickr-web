import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../lib/test/db.js";
import type { ColumnMapping } from "../../lib/picker/types.js";
import { createTenant } from "../services/tenants.js";
import { tenantScopedDb } from "./scoped.js";

const WEIGHTED_UPLOAD = [
  { Name: "Alice" },
  { Name: "Alice" },
  { Name: "Alice" },
  { Name: "Bob" },
];

const NAMES_ONLY_MAPPING: ColumnMapping = {
  nameColumn: "Name",
  identityColumns: ["Name"],
  displaySuffix: { kind: "none" },
};

describe("entry mode affects addRows", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("weighted (default): Alice × 3 → 1 contestant, 3 entries", async () => {
    const t = await createTenant(fixture.db, { slug: "a", name: "A" });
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
    await scoped.participants.addRows(ev.id, WEIGHTED_UPLOAD, NAMES_ONLY_MAPPING);
    const counts = await scoped.participants.countsForEvent(ev.id);
    expect(counts.contestants).toBe(2);
    expect(counts.entries).toBe(4);
  });

  it("uniform: Alice × 3 → 1 contestant, 1 entry", async () => {
    const t = await createTenant(fixture.db, { slug: "a", name: "A" });
    const scoped = tenantScopedDb(fixture.db, t.id);
    const ev = await scoped.events.create({
      title: "E",
      columnMapping: null,
      status: "setup",
      entryMode: "uniform",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });
    await scoped.participants.addRows(ev.id, WEIGHTED_UPLOAD, NAMES_ONLY_MAPPING);
    const counts = await scoped.participants.countsForEvent(ev.id);
    expect(counts.contestants).toBe(2);
    expect(counts.entries).toBe(2);
  });

  it("uniform: second upload of same name doesn't add another entry", async () => {
    const t = await createTenant(fixture.db, { slug: "a", name: "A" });
    const scoped = tenantScopedDb(fixture.db, t.id);
    const ev = await scoped.events.create({
      title: "E",
      columnMapping: null,
      status: "setup",
      entryMode: "uniform",
      currentPrizeIndex: 0,
      currentBatchIndex: 0,
      completedAt: null,
    });
    await scoped.participants.addRows(ev.id, [{ Name: "Alice" }], NAMES_ONLY_MAPPING);
    await scoped.participants.addRows(
      ev.id,
      [{ Name: "Alice" }, { Name: "Alice" }, { Name: "Bob" }],
      NAMES_ONLY_MAPPING,
    );
    const counts = await scoped.participants.countsForEvent(ev.id);
    expect(counts.contestants).toBe(2);
    expect(counts.entries).toBe(2);
  });

  it("switching mode mid-event affects only subsequent uploads", async () => {
    const t = await createTenant(fixture.db, { slug: "a", name: "A" });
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
    await scoped.participants.addRows(
      ev.id,
      [{ Name: "Alice" }, { Name: "Alice" }],
      NAMES_ONLY_MAPPING,
    );
    await scoped.events.updateEntryMode(ev.id, "uniform");
    await scoped.participants.addRows(
      ev.id,
      [{ Name: "Bob" }, { Name: "Bob" }, { Name: "Bob" }],
      NAMES_ONLY_MAPPING,
    );
    const counts = await scoped.participants.countsForEvent(ev.id);
    expect(counts.contestants).toBe(2);
    expect(counts.entries).toBe(3); // Alice ×2 (weighted) + Bob ×1 (uniform)
  });
});
