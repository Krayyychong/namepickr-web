import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ColumnMapping, Row } from "../../lib/picker/types.js";
import { makeTestDb, type TestDb } from "../../lib/test/db.js";
import { createTenant } from "../services/tenants.js";
import {
  MAX_PARAMS_PER_STMT,
  chunkForColumns,
  tenantScopedDb,
} from "./scoped.js";

const NAMES_ONLY: ColumnMapping = {
  nameColumn: "Name",
  identityColumns: ["Name"],
  displaySuffix: { kind: "none" },
};

async function makeEvent(fixture: TestDb) {
  const t = await createTenant(fixture.db, { slug: "big", name: "Big" });
  const scoped = tenantScopedDb(fixture.db, t.id);
  const ev = await scoped.events.create({
    title: "Big",
    columnMapping: null,
    status: "setup",
    entryMode: "weighted",
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    completedAt: null,
  });
  return { scoped, eventId: ev.id };
}

describe("chunkForColumns pins the param-cap math", () => {
  it("returns no chunks for an empty array", () => {
    expect(chunkForColumns([], 5)).toEqual([]);
  });

  it("returns a single chunk when (rows × columns) fits the cap", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ v: i }));
    const chunks = chunkForColumns(rows, 5);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(10);
  });

  it("every chunk honors (chunkSize × columnsPerRow) <= MAX_PARAMS_PER_STMT", () => {
    for (const cols of [2, 5, 7, 11, 23]) {
      const rows = Array.from({ length: 1000 }, (_, i) => i);
      const chunks = chunkForColumns(rows, cols);
      for (const chunk of chunks) {
        expect(chunk.length * cols).toBeLessThanOrEqual(MAX_PARAMS_PER_STMT);
      }
      const rejoined = chunks.flat();
      expect(rejoined).toEqual(rows);
    }
  });

  it("is a no-op with chunkSize = 1 when columnsPerRow exceeds the cap", () => {
    const rows = Array.from({ length: 3 }, (_, i) => i);
    const chunks = chunkForColumns(rows, MAX_PARAMS_PER_STMT + 10);
    expect(chunks).toHaveLength(3);
    expect(chunks.every((c) => c.length === 1)).toBe(true);
  });
});

describe("addRows regression: real-world xlsx upload shape", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  // Mirrors the xlsx that triggered the original crash: ~800 rows, the
  // identity columns include multi-part values, and the display suffix
  // pulls from a separate column. An unchunked INSERT of this shape
  // exceeds D1's per-statement parameter cap (798 rows × 5 entry
  // columns = 3,990 params, over the ~100 default). This test is
  // phrased against the observable behavior (counts come out right)
  // but exists specifically so a future revert of the chunking loop
  // would break the scale-sensitive contract.
  it("inserts 800 rows with multi-column identity + suffix mapping", async () => {
    const { scoped, eventId } = await makeEvent(fixture);
    const mapping: ColumnMapping = {
      nameColumn: "Name",
      identityColumns: ["PF Number", "Name", "Department", "Eligibility"],
      displaySuffix: { kind: "full", column: "PF Number" },
    };
    const rows: Row[] = Array.from({ length: 800 }, (_, i) => ({
      "PF Number": String(100000 + i).padStart(8, "0"),
      Name: `Participant ${i}`,
      Department: i % 2 === 0 ? "Finance" : "Community",
      Eligibility: "yes",
    }));

    const result = await scoped.participants.addRows(eventId, rows, mapping);
    expect(result.addedContestants).toBe(800);
    expect(result.addedEntries).toBe(800);

    const counts = await scoped.participants.countsForEvent(eventId);
    expect(counts.contestants).toBe(800);
    expect(counts.entries).toBe(800);

    const sample = (await scoped.participants.listContestantsForEvent(eventId))[0];
    expect(sample.displaySuffix).toMatch(/^\d{8}$/);
  });

  it("weighted: 800 duplicates of 100 names expand into 800 entries", async () => {
    const { scoped, eventId } = await makeEvent(fixture);
    const rows: Row[] = Array.from({ length: 800 }, (_, i) => ({
      Name: `Person ${i % 100}`,
    }));
    const result = await scoped.participants.addRows(eventId, rows, NAMES_ONLY);
    expect(result.addedContestants).toBe(100);
    expect(result.addedEntries).toBe(800);

    const counts = await scoped.participants.countsForEvent(eventId);
    expect(counts.contestants).toBe(100);
    expect(counts.entries).toBe(800);
  });
});
