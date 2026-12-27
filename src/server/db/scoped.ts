import { and, asc, eq, sql } from "drizzle-orm";

import { dedupeIntoContestants } from "../../lib/picker/identity.js";
import type { ColumnMapping, Row } from "../../lib/picker/types.js";
import type {
  NewAuditLog,
  NewDraw,
  NewEvent,
  NewPrize,
} from "../../types/db.js";
import { ulid } from "../ids.js";
import type { Db } from "./index.js";
import {
  auditLogs,
  contestants,
  draws,
  entries,
  events,
  prizes,
} from "./schema.js";

export type TenantScopedDb = ReturnType<typeof tenantScopedDb>;

// shortcut: D1 caps bound parameters per statement at ~100. Chunk any
// bulk insert so (rows × columns) stays well below. Replace with
// `db.batch([...])` round-trip batching when latency on big uploads
// starts to matter.
export const MAX_PARAMS_PER_STMT = 90;

export function chunkForColumns<T>(rows: T[], columnsPerRow: number): T[][] {
  const chunkSize = Math.max(1, Math.floor(MAX_PARAMS_PER_STMT / columnsPerRow));
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += chunkSize) {
    out.push(rows.slice(i, i + chunkSize));
  }
  return out;
}

export function tenantScopedDb(db: Db, tenantId: string) {
  return {
    events: {
      list: () =>
        db.select().from(events).where(eq(events.tenantId, tenantId)).all(),

      get: (id: string) =>
        db
          .select()
          .from(events)
          .where(and(eq(events.tenantId, tenantId), eq(events.id, id)))
          .get(),

      create: async (input: Omit<NewEvent, "id" | "tenantId" | "createdAt">) => {
        const [row] = await db
          .insert(events)
          .values({ ...input, id: ulid(), tenantId })
          .returning();
        return row;
      },

      updateIndices: async (
        eventId: string,
        patch: { currentPrizeIndex?: number; currentBatchIndex?: number },
      ) => {
        await db
          .update(events)
          .set(patch)
          .where(and(eq(events.tenantId, tenantId), eq(events.id, eventId)));
      },

      updateEntryMode: async (eventId: string, entryMode: "weighted" | "uniform") => {
        await db
          .update(events)
          .set({ entryMode })
          .where(and(eq(events.tenantId, tenantId), eq(events.id, eventId)));
      },
    },

    participants: {
      countsForEvent: async (eventId: string) => {
        const [row] = await db
          .select({ entries: sql<number>`count(*)`.as("entries") })
          .from(entries)
          .where(and(eq(entries.tenantId, tenantId), eq(entries.eventId, eventId)));
        const [cRow] = await db
          .select({ contestants: sql<number>`count(*)`.as("contestants") })
          .from(contestants)
          .where(and(eq(contestants.tenantId, tenantId), eq(contestants.eventId, eventId)));
        return {
          entries: Number(row?.entries ?? 0),
          contestants: Number(cRow?.contestants ?? 0),
        };
      },

      listContestantsForEvent: (eventId: string) =>
        db
          .select()
          .from(contestants)
          .where(and(eq(contestants.tenantId, tenantId), eq(contestants.eventId, eventId)))
          .all(),

      listEntriesForEvent: (eventId: string) =>
        db
          .select()
          .from(entries)
          .where(and(eq(entries.tenantId, tenantId), eq(entries.eventId, eventId)))
          .all(),

      addRows: async (
        eventId: string,
        rows: Row[],
        mapping: ColumnMapping,
      ) => {
        const rowsWithIds = rows.map((row) => ({ id: ulid(), row }));
        const nextContestants = dedupeIntoContestants(rowsWithIds, mapping);
        if (nextContestants.length === 0) {
          return { addedContestants: 0, addedEntries: 0 };
        }

        const [event] = await db
          .select({ entryMode: events.entryMode })
          .from(events)
          .where(and(eq(events.tenantId, tenantId), eq(events.id, eventId)));
        const entryMode = event?.entryMode ?? "weighted";

        const existingKeyRows = await db
          .select({ key: contestants.key })
          .from(contestants)
          .where(and(eq(contestants.tenantId, tenantId), eq(contestants.eventId, eventId)))
          .all();
        const existingKeys = new Set(existingKeyRows.map((r) => r.key));

        const newContestants = nextContestants
          .filter((c) => !existingKeys.has(c.key))
          .map((c) => ({
            id: ulid(),
            tenantId,
            eventId,
            key: c.key,
            displayName: c.displayName,
            displaySuffix: c.displaySuffix,
            prizeWonId: null,
          }));
        if (newContestants.length > 0) {
          for (const chunk of chunkForColumns(newContestants, 7)) {
            await db.insert(contestants).values(chunk);
          }
        }

        let entriesToInsert: { entryId: string; contestantKey: string }[];
        if (entryMode === "uniform") {
          const existingEntryKeys = await db
            .select({ key: entries.contestantKey })
            .from(entries)
            .where(and(eq(entries.tenantId, tenantId), eq(entries.eventId, eventId)))
            .all();
          const alreadyHasEntry = new Set(existingEntryKeys.map((r) => r.key));
          entriesToInsert = nextContestants
            .filter((c) => !alreadyHasEntry.has(c.key))
            .map((c) => ({ entryId: c.entryIds[0]!, contestantKey: c.key }));
        } else {
          const entryIdToContestantKey = new Map<string, string>();
          for (const contestant of nextContestants) {
            for (const entryId of contestant.entryIds) {
              entryIdToContestantKey.set(entryId, contestant.key);
            }
          }
          entriesToInsert = [...entryIdToContestantKey.entries()].map(
            ([entryId, contestantKey]) => ({ entryId, contestantKey }),
          );
        }

        const rowById = new Map(rowsWithIds.map((r) => [r.id, r.row]));
        const newEntries = entriesToInsert.map(({ entryId, contestantKey }) => ({
          id: entryId,
          tenantId,
          eventId,
          row: rowById.get(entryId)!,
          contestantKey,
        }));
        if (newEntries.length > 0) {
          for (const chunk of chunkForColumns(newEntries, 5)) {
            await db.insert(entries).values(chunk);
          }
        }

        await db
          .update(events)
          .set({ columnMapping: mapping })
          .where(and(eq(events.tenantId, tenantId), eq(events.id, eventId)));

        return {
          addedContestants: newContestants.length,
          addedEntries: newEntries.length,
        };
      },
    },

    contestants: {
      markWon: async (eventId: string, contestantKey: string, prizeId: string) => {
        await db
          .update(contestants)
          .set({ prizeWonId: prizeId })
          .where(
            and(
              eq(contestants.tenantId, tenantId),
              eq(contestants.eventId, eventId),
              eq(contestants.key, contestantKey),
            ),
          );
      },
    },

    prizes: {
      listForEvent: (eventId: string) =>
        db
          .select()
          .from(prizes)
          .where(and(eq(prizes.tenantId, tenantId), eq(prizes.eventId, eventId)))
          .orderBy(prizes.orderIndex)
          .all(),

      create: async (
        eventId: string,
        input: Omit<
          NewPrize,
          "id" | "tenantId" | "eventId" | "orderIndex" | "createdAt"
        >,
      ) => {
        const existing = await db
          .select({ id: prizes.id })
          .from(prizes)
          .where(and(eq(prizes.tenantId, tenantId), eq(prizes.eventId, eventId)))
          .all();
        const [row] = await db
          .insert(prizes)
          .values({
            ...input,
            id: ulid(),
            tenantId,
            eventId,
            orderIndex: existing.length,
          })
          .returning();
        return row;
      },

      update: async (
        prizeId: string,
        patch: Partial<Pick<NewPrize, "name" | "description" | "quantity" | "defaultBatchSize">>,
      ) => {
        if (Object.keys(patch).length === 0) return null;
        const [row] = await db
          .update(prizes)
          .set(patch)
          .where(and(eq(prizes.tenantId, tenantId), eq(prizes.id, prizeId)))
          .returning();
        return row ?? null;
      },

      delete: async (
        prizeId: string,
      ): Promise<{ ok: true } | { ok: false; reason: "has_draws" | "not_found" }> => {
        const [prize] = await db
          .select({ id: prizes.id })
          .from(prizes)
          .where(and(eq(prizes.tenantId, tenantId), eq(prizes.id, prizeId)));
        if (!prize) return { ok: false, reason: "not_found" };
        const [drawCount] = await db
          .select({ n: sql<number>`count(*)`.as("n") })
          .from(draws)
          .where(and(eq(draws.tenantId, tenantId), eq(draws.prizeId, prizeId)));
        if (Number(drawCount?.n ?? 0) > 0) return { ok: false, reason: "has_draws" };
        await db
          .delete(prizes)
          .where(and(eq(prizes.tenantId, tenantId), eq(prizes.id, prizeId)));
        return { ok: true };
      },
    },

    draws: {
      listForEvent: (eventId: string) =>
        db
          .select()
          .from(draws)
          .where(and(eq(draws.tenantId, tenantId), eq(draws.eventId, eventId)))
          .orderBy(asc(draws.drawnAt))
          .all(),

      create: async (input: Omit<NewDraw, "tenantId" | "createdAt">) => {
        const [row] = await db
          .insert(draws)
          .values({ ...input, tenantId })
          .returning();
        return row;
      },
    },

    auditLogs: {
      create: async (input: Omit<NewAuditLog, "id" | "tenantId" | "createdAt">) => {
        const [row] = await db
          .insert(auditLogs)
          .values({ ...input, id: ulid(), tenantId })
          .returning();
        return row;
      },
    },
  };
}
