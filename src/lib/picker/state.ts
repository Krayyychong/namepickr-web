import { findContestantByDisplayName, getPresetNamesForPrize } from "./presets.js";
import type { DrawResult, Entry, PickerState, Prize } from "./types.js";

export function createEmptyState(): PickerState {
  return {
    version: 2,
    title: "",
    columnMapping: null,
    entries: [],
    contestants: [],
    prizes: [],
    presets: [],
    currentPrizeIndex: 0,
    currentBatchIndex: 0,
    status: "setup",
  };
}

function randomInt(max: number): number {
  if (max <= 0) throw new Error("randomInt max must be positive");
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

export function currentPool(state: Pick<PickerState, "entries" | "contestants">): Entry[] {
  const excludedKeys = new Set(
    state.contestants.filter((c) => c.prizeWonId !== null).map((c) => c.key),
  );
  return state.entries.filter((e) => !excludedKeys.has(e.contestantKey));
}

export function pickWeightedWinner(
  state: Pick<PickerState, "entries" | "contestants">,
): Entry {
  const pool = currentPool(state);
  if (pool.length === 0) throw new Error("Pool is empty — no eligible contestants");
  return pool[randomInt(pool.length)];
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function reservedKeysForFuturePrizes(state: PickerState): Set<string> {
  const reserved = new Set<string>();
  for (let i = state.currentPrizeIndex + 1; i < state.prizes.length; i++) {
    const names = getPresetNamesForPrize(state.prizes[i], state.presets);
    for (const name of names) {
      const c = findContestantByDisplayName(state, name);
      if (c && !c.prizeWonId) reserved.add(c.key);
    }
  }
  return reserved;
}

export function drawBatch(state: PickerState, requestedSize: number): DrawResult {
  const prize = state.prizes[state.currentPrizeIndex];
  if (!prize) throw new Error("No current prize");

  const winners: Entry[] = [];
  let poolExhausted = false;

  const presetNames = getPresetNamesForPrize(prize, state.presets);
  const alreadyDrawnKeys = new Set(prize.drawn.flatMap((b) => b.winnerKeys));
  const eligiblePresets = presetNames.filter((name) => {
    const c = findContestantByDisplayName(state, name);
    if (!c) return false;
    if (c.prizeWonId || alreadyDrawnKeys.has(c.key)) return false;
    return !!state.entries.find((e) => e.contestantKey === c.key);
  });

  const remainingSlots = Math.max(0, (prize.quantity ?? requestedSize) - alreadyDrawnKeys.size);
  const remainingBatches = Math.max(1, Math.ceil(remainingSlots / requestedSize));
  const presetsThisBatch = Math.min(
    requestedSize,
    Math.ceil(eligiblePresets.length / remainingBatches),
  );
  for (let i = 0; i < presetsThisBatch; i++) {
    const contestant = findContestantByDisplayName(state, eligiblePresets[i]);
    if (!contestant) continue;
    const entry = state.entries.find((e) => e.contestantKey === contestant.key);
    if (!entry) continue;
    contestant.prizeWonId = prize.id;
    winners.push(entry);
  }

  const reserved = reservedKeysForFuturePrizes(state);
  while (winners.length < requestedSize) {
    const pool = currentPool(state).filter((e) => !reserved.has(e.contestantKey));
    if (pool.length === 0) {
      poolExhausted = true;
      break;
    }
    const winnerEntry = pool[randomInt(pool.length)];
    const contestant = state.contestants.find((c) => c.key === winnerEntry.contestantKey);
    if (!contestant) continue;
    contestant.prizeWonId = prize.id;
    winners.push(winnerEntry);
  }

  shuffleInPlace(winners);

  prize.drawn.push({
    batchIndex: state.currentBatchIndex,
    winnerKeys: winners.map((w) => w.contestantKey),
    timestamp: Date.now(),
  });
  state.currentBatchIndex += 1;

  return { winners, poolExhausted };
}

export function undoLastBatch(state: PickerState): void {
  const prize = state.prizes[state.currentPrizeIndex];
  if (!prize || prize.drawn.length === 0) return;
  const last = prize.drawn.pop();
  if (!last) return;
  for (const key of last.winnerKeys) {
    const c = state.contestants.find((x) => x.key === key);
    if (c) c.prizeWonId = null;
  }
  state.currentBatchIndex = Math.max(0, state.currentBatchIndex - 1);
}

export function advancePrize(state: Pick<PickerState, "currentPrizeIndex" | "currentBatchIndex">): void {
  state.currentPrizeIndex += 1;
  state.currentBatchIndex = 0;
}

export function winnersDrawnForPrize(prize: Prize): number {
  return prize.drawn.reduce((sum, b) => sum + b.winnerKeys.length, 0);
}

export function remainingForPrize(prize: Prize): number {
  return prize.quantity - winnersDrawnForPrize(prize);
}

export function isEventComplete(state: Pick<PickerState, "prizes">): boolean {
  if (state.prizes.length === 0) return false;
  return state.prizes.every((p) => {
    const qty = Number(p.quantity);
    if (!qty || qty < 1) return false;
    return winnersDrawnForPrize(p) >= qty;
  });
}
