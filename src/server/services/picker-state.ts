import type { PickerState } from "../../lib/picker/types.js";
import type { TenantScopedDb } from "../db/scoped.js";

export async function loadPickerState(
  scoped: TenantScopedDb,
  eventId: string,
): Promise<PickerState | null> {
  const event = await scoped.events.get(eventId);
  if (!event) return null;

  const [prizesRows, contestantsRows, entriesRows, drawsRows] = await Promise.all([
    scoped.prizes.listForEvent(eventId),
    scoped.participants.listContestantsForEvent(eventId),
    scoped.participants.listEntriesForEvent(eventId),
    scoped.draws.listForEvent(eventId),
  ]);

  const drawsByPrize = new Map<string, typeof drawsRows>();
  for (const d of drawsRows) {
    const list = drawsByPrize.get(d.prizeId) ?? [];
    list.push(d);
    drawsByPrize.set(d.prizeId, list);
  }

  const entryIdsByKey = new Map<string, string[]>();
  for (const e of entriesRows) {
    const list = entryIdsByKey.get(e.contestantKey) ?? [];
    list.push(e.id);
    entryIdsByKey.set(e.contestantKey, list);
  }

  return {
    version: 2,
    title: event.title,
    columnMapping: event.columnMapping,
    entries: entriesRows.map((e) => ({
      id: e.id,
      row: e.row,
      contestantKey: e.contestantKey,
    })),
    contestants: contestantsRows.map((c) => ({
      key: c.key,
      displayName: c.displayName,
      displaySuffix: c.displaySuffix,
      entryIds: entryIdsByKey.get(c.key) ?? [],
      prizeWonId: c.prizeWonId,
    })),
    prizes: prizesRows.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      quantity: p.quantity,
      defaultBatchSize: p.defaultBatchSize,
      drawn: (drawsByPrize.get(p.id) ?? [])
        .sort((a, b) => a.batchIndex - b.batchIndex)
        .map((d) => ({
          batchIndex: d.batchIndex,
          winnerKeys: d.winnerContestantKeys,
          timestamp: d.drawnAt.getTime(),
        })),
    })),
    presets: [],
    currentPrizeIndex: event.currentPrizeIndex,
    currentBatchIndex: event.currentBatchIndex,
    status: event.status,
  };
}
