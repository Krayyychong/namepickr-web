import {
  advancePrize,
  currentPool,
  drawBatch,
  winnersDrawnForPrize,
} from "../../lib/picker/state.js";
import type { Entry } from "../../lib/picker/types.js";
import type { User } from "../../types/db.js";
import type { TenantScopedDb } from "../db/scoped.js";
import { ulid } from "../ids.js";
import { loadPickerState } from "./picker-state.js";

export type ExecuteDrawResult =
  | {
      ok: true;
      winners: Entry[];
      poolExhausted: boolean;
      prizeComplete: boolean;
      currentPrizeIndex: number;
      currentBatchIndex: number;
      drawId: string;
    }
  | { ok: false; code: "event_not_found" | "no_current_prize" | "no_participants" };

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function executeDraw(
  scoped: TenantScopedDb,
  user: User,
  eventId: string,
  batchSize: number,
): Promise<ExecuteDrawResult> {
  const state = await loadPickerState(scoped, eventId);
  if (!state) return { ok: false, code: "event_not_found" };

  const currentPrize = state.prizes[state.currentPrizeIndex];
  if (!currentPrize) return { ok: false, code: "no_current_prize" };

  if (state.entries.length === 0) {
    return { ok: false, code: "no_participants" };
  }

  const poolBefore = currentPool(state);
  const poolKeys = [...new Set(poolBefore.map((e) => e.contestantKey))].sort();
  const poolHash = await sha256Hex(poolKeys.join("|"));

  const result = drawBatch(state, batchSize);
  const addedBatch = currentPrize.drawn[currentPrize.drawn.length - 1];
  const drawnBatchIndex = addedBatch?.batchIndex ?? 0;
  const prizeComplete = winnersDrawnForPrize(currentPrize) >= currentPrize.quantity;
  if (prizeComplete) advancePrize(state);

  const now = new Date();
  const drawId = ulid();
  await scoped.draws.create({
    id: drawId,
    eventId,
    prizeId: currentPrize.id,
    batchIndex: drawnBatchIndex,
    winnerContestantKeys: result.winners.map((w) => w.contestantKey),
    actorUserId: user.id,
    drawnAt: now,
  });

  await scoped.auditLogs.create({
    eventId,
    drawId,
    actorUserId: user.id,
    timestamp: now,
    randomSource: "crypto.getRandomValues",
    poolHash,
    winnerKeys: result.winners.map((w) => w.contestantKey),
    presetWinnerKeys: [],
  });

  for (const winner of result.winners) {
    await scoped.contestants.markWon(eventId, winner.contestantKey, currentPrize.id);
  }

  await scoped.events.updateIndices(eventId, {
    currentBatchIndex: state.currentBatchIndex,
    currentPrizeIndex: state.currentPrizeIndex,
  });

  return {
    ok: true,
    winners: result.winners,
    poolExhausted: result.poolExhausted,
    prizeComplete,
    currentPrizeIndex: state.currentPrizeIndex,
    currentBatchIndex: state.currentBatchIndex,
    drawId,
  };
}
