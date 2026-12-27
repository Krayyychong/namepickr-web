import { describe, it, expect } from "vitest";
import {
  advancePrize,
  createEmptyState,
  currentPool,
  drawBatch,
  isEventComplete,
  pickWeightedWinner,
  remainingForPrize,
  undoLastBatch,
  winnersDrawnForPrize,
} from "./state.js";
import type { PickerState, Prize } from "./types.js";

describe("createEmptyState", () => {
  it("returns a well-formed empty state (v2 shape)", () => {
    const s = createEmptyState();
    expect(s.version).toBe(2);
    expect(s.title).toBe("");
    expect(s.columnMapping).toBeNull();
    expect(s.entries).toEqual([]);
    expect(s.contestants).toEqual([]);
    expect(s.prizes).toEqual([]);
    expect(s.presets).toEqual([]);
    expect(s.currentPrizeIndex).toBe(0);
    expect(s.currentBatchIndex).toBe(0);
    expect(s.status).toBe("setup");
  });
});

describe("currentPool", () => {
  it("returns all entries when no one has won", () => {
    const s = {
      entries: [
        { id: "1", row: {}, contestantKey: "a" },
        { id: "2", row: {}, contestantKey: "b" },
      ],
      contestants: [
        { key: "a", displayName: "A", displaySuffix: "", entryIds: ["1"], prizeWonId: null },
        { key: "b", displayName: "B", displaySuffix: "", entryIds: ["2"], prizeWonId: null },
      ],
    };
    expect(currentPool(s)).toHaveLength(2);
  });

  it("excludes entries of contestants who have already won a prize", () => {
    const s = {
      entries: [
        { id: "1", row: {}, contestantKey: "a" },
        { id: "2", row: {}, contestantKey: "a" },
        { id: "3", row: {}, contestantKey: "b" },
      ],
      contestants: [
        { key: "a", displayName: "A", displaySuffix: "", entryIds: ["1", "2"], prizeWonId: "p1" },
        { key: "b", displayName: "B", displaySuffix: "", entryIds: ["3"], prizeWonId: null },
      ],
    };
    const pool = currentPool(s);
    expect(pool).toHaveLength(1);
    expect(pool[0].id).toBe("3");
  });
});

describe("pickWeightedWinner", () => {
  it("returns an entry whose contestant has not won", () => {
    const s = {
      entries: [
        { id: "1", row: {}, contestantKey: "a" },
        { id: "2", row: {}, contestantKey: "b" },
        { id: "3", row: {}, contestantKey: "c" },
      ],
      contestants: [
        { key: "a", displayName: "A", displaySuffix: "", entryIds: ["1"], prizeWonId: "p1" },
        { key: "b", displayName: "B", displaySuffix: "", entryIds: ["2"], prizeWonId: null },
        { key: "c", displayName: "C", displaySuffix: "", entryIds: ["3"], prizeWonId: null },
      ],
    };
    for (let i = 0; i < 100; i++) {
      const winner = pickWeightedWinner(s);
      expect(["b", "c"]).toContain(winner.contestantKey);
    }
  });

  it("weights contestants by entry count (5x entries → ~5x wins)", () => {
    const entries = [];
    for (let i = 0; i < 50; i++) entries.push({ id: String(i), row: {}, contestantKey: "heavy" });
    for (let i = 50; i < 60; i++) entries.push({ id: String(i), row: {}, contestantKey: "light" });
    const s = {
      entries,
      contestants: [
        {
          key: "heavy",
          displayName: "H",
          displaySuffix: "",
          entryIds: entries.filter((e) => e.contestantKey === "heavy").map((e) => e.id),
          prizeWonId: null,
        },
        {
          key: "light",
          displayName: "L",
          displaySuffix: "",
          entryIds: entries.filter((e) => e.contestantKey === "light").map((e) => e.id),
          prizeWonId: null,
        },
      ],
    };
    let heavy = 0;
    let light = 0;
    const iterations = 10000;
    for (let i = 0; i < iterations; i++) {
      const w = pickWeightedWinner(s);
      if (w.contestantKey === "heavy") heavy++;
      else light++;
    }
    const ratio = heavy / light;
    expect(ratio).toBeGreaterThan(4.25);
    expect(ratio).toBeLessThan(5.75);
  });

  it("throws when pool is empty", () => {
    const s = { entries: [], contestants: [] };
    expect(() => pickWeightedWinner(s)).toThrow();
  });
});

describe("drawBatch", () => {
  function makeState(): PickerState {
    const s = createEmptyState();
    for (let i = 0; i < 10; i++) {
      const key = "c" + i;
      s.entries.push({ id: String(i), row: { Name: "Name" + i }, contestantKey: key });
      s.contestants.push({
        key,
        displayName: "Name" + i,
        displaySuffix: "",
        entryIds: [String(i)],
        prizeWonId: null,
      });
    }
    s.prizes.push({
      id: "pz1",
      name: "Consolation",
      description: "",
      quantity: 5,
      defaultBatchSize: 5,
      drawn: [],
    });
    return s;
  }

  it("draws N unique contestants and marks them with the prize id", () => {
    const s = makeState();
    const result = drawBatch(s, 5);
    expect(result.winners).toHaveLength(5);
    const keys = result.winners.map((w) => w.contestantKey);
    expect(new Set(keys).size).toBe(5);
    for (const key of keys) {
      const c = s.contestants.find((x) => x.key === key);
      expect(c?.prizeWonId).toBe("pz1");
    }
  });

  it("records the batch in prize.drawn with a timestamp", () => {
    const s = makeState();
    drawBatch(s, 3);
    expect(s.prizes[0].drawn).toHaveLength(1);
    expect(s.prizes[0].drawn[0].batchIndex).toBe(0);
    expect(s.prizes[0].drawn[0].winnerKeys).toHaveLength(3);
    expect(typeof s.prizes[0].drawn[0].timestamp).toBe("number");
  });

  it("increments currentBatchIndex", () => {
    const s = makeState();
    drawBatch(s, 2);
    expect(s.currentBatchIndex).toBe(1);
    drawBatch(s, 2);
    expect(s.currentBatchIndex).toBe(2);
  });

  it("caps batch size at pool.size (pool exhaustion)", () => {
    const s = makeState();
    for (let i = 0; i < 7; i++) s.contestants[i].prizeWonId = "other";
    const result = drawBatch(s, 5);
    expect(result.winners).toHaveLength(3);
    expect(result.poolExhausted).toBe(true);
  });

  it("prevents the same contestant from winning twice within a batch (weighted case)", () => {
    const s = createEmptyState();
    for (let i = 0; i < 100; i++) s.entries.push({ id: String(i), row: {}, contestantKey: "heavy" });
    s.entries.push({ id: "100", row: {}, contestantKey: "a" });
    s.entries.push({ id: "101", row: {}, contestantKey: "b" });
    s.entries.push({ id: "102", row: {}, contestantKey: "c" });
    s.contestants.push(
      {
        key: "heavy",
        displayName: "H",
        displaySuffix: "",
        entryIds: Array.from({ length: 100 }, (_, i) => String(i)),
        prizeWonId: null,
      },
      { key: "a", displayName: "A", displaySuffix: "", entryIds: ["100"], prizeWonId: null },
      { key: "b", displayName: "B", displaySuffix: "", entryIds: ["101"], prizeWonId: null },
      { key: "c", displayName: "C", displaySuffix: "", entryIds: ["102"], prizeWonId: null },
    );
    s.prizes.push({
      id: "pz1",
      name: "P",
      description: "",
      quantity: 4,
      defaultBatchSize: 4,
      drawn: [],
    });
    const result = drawBatch(s, 4);
    const keys = result.winners.map((w) => w.contestantKey);
    expect(new Set(keys).size).toBe(4);
  });

  it("draws preset winners first (invisibly) then fills the rest at random", () => {
    const s = createEmptyState();
    for (let i = 0; i < 20; i++) {
      s.entries.push({ id: String(i), row: {}, contestantKey: "c" + i });
      s.contestants.push({
        key: "c" + i,
        displayName: "Name" + i,
        displaySuffix: "",
        entryIds: [String(i)],
        prizeWonId: null,
      });
    }
    s.prizes.push({
      id: "pz1",
      name: "Honda Civic",
      description: "Grand prize",
      quantity: 3,
      defaultBatchSize: 3,
      drawn: [],
    });
    s.presets.push({ matchPrize: "Honda", names: ["Name5"] });

    const result = drawBatch(s, 3);
    const keys = result.winners.map((w) => w.contestantKey);
    expect(keys).toContain("c5");
    expect(new Set(keys).size).toBe(3);
  });

  it("reserves preset winners for a later prize from an earlier random draw", () => {
    const s = createEmptyState();
    for (let i = 0; i < 5; i++) {
      s.entries.push({ id: String(i), row: {}, contestantKey: "c" + i });
      s.contestants.push({
        key: "c" + i,
        displayName: "Name" + i,
        displaySuffix: "",
        entryIds: [String(i)],
        prizeWonId: null,
      });
    }
    s.prizes.push(
      {
        id: "pz1",
        name: "Consolation",
        description: "",
        quantity: 4,
        defaultBatchSize: 4,
        drawn: [],
      },
      {
        id: "pz2",
        name: "Grand Prize",
        description: "",
        quantity: 1,
        defaultBatchSize: 1,
        drawn: [],
      },
    );
    s.presets.push({ matchPrize: "Grand", names: ["Name2"] });

    const result = drawBatch(s, 4);
    const keys = result.winners.map((w) => w.contestantKey);
    expect(keys).not.toContain("c2");
    expect(result.winners).toHaveLength(4);
  });
});

describe("undoLastBatch", () => {
  it("restores contestants to the pool and removes the last batch entry", () => {
    const s: PickerState = {
      ...createEmptyState(),
      entries: [
        { id: "1", row: {}, contestantKey: "a" },
        { id: "2", row: {}, contestantKey: "b" },
      ],
      contestants: [
        { key: "a", displayName: "A", displaySuffix: "", entryIds: ["1"], prizeWonId: "pz1" },
        { key: "b", displayName: "B", displaySuffix: "", entryIds: ["2"], prizeWonId: null },
      ],
      prizes: [
        {
          id: "pz1",
          name: "P",
          description: "",
          quantity: 1,
          defaultBatchSize: 1,
          drawn: [{ batchIndex: 0, winnerKeys: ["a"], timestamp: 1 }],
        },
      ],
      currentBatchIndex: 1,
    };
    undoLastBatch(s);
    expect(s.contestants[0].prizeWonId).toBeNull();
    expect(s.prizes[0].drawn).toHaveLength(0);
    expect(s.currentBatchIndex).toBe(0);
  });
});

describe("advancePrize", () => {
  it("increments currentPrizeIndex and resets currentBatchIndex", () => {
    const s = { currentPrizeIndex: 0, currentBatchIndex: 3 };
    advancePrize(s);
    expect(s.currentPrizeIndex).toBe(1);
    expect(s.currentBatchIndex).toBe(0);
  });
});

describe("isEventComplete", () => {
  it("false when a prize has undrawn quantity", () => {
    const s = {
      prizes: [
        {
          id: "p1",
          name: "",
          description: "",
          quantity: 5,
          defaultBatchSize: 5,
          drawn: [{ batchIndex: 0, winnerKeys: ["a", "b"], timestamp: 1 }],
        },
      ],
    };
    expect(isEventComplete(s)).toBe(false);
  });
  it("true when all prizes exhausted their quantity", () => {
    const s = {
      prizes: [
        {
          id: "p1",
          name: "",
          description: "",
          quantity: 2,
          defaultBatchSize: 2,
          drawn: [{ batchIndex: 0, winnerKeys: ["a", "b"], timestamp: 1 }],
        },
        {
          id: "p2",
          name: "",
          description: "",
          quantity: 1,
          defaultBatchSize: 1,
          drawn: [{ batchIndex: 0, winnerKeys: ["c"], timestamp: 1 }],
        },
      ],
    };
    expect(isEventComplete(s)).toBe(true);
  });
});

describe("winnersDrawnForPrize / remainingForPrize", () => {
  it("sum winnerKeys across all batches", () => {
    const p: Prize = {
      id: "p",
      name: "",
      description: "",
      quantity: 10,
      defaultBatchSize: 5,
      drawn: [
        { batchIndex: 0, winnerKeys: ["a", "b", "c"], timestamp: 1 },
        { batchIndex: 1, winnerKeys: ["d"], timestamp: 2 },
      ],
    };
    expect(winnersDrawnForPrize(p)).toBe(4);
    expect(remainingForPrize(p)).toBe(6);
  });
});
