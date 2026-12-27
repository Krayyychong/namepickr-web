import { and, asc, eq, sql } from "drizzle-orm";

import { normalizeField } from "../../lib/picker/identity.js";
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

      addNames: async (eventId: string, names: string[]) => {
        const byKey = new Map<string, { display: string; occurrences: number }>();
        for (const raw of names) {
          const key = normalizeField(raw);
          if (!key) continue;
          const existing = byKey.get(key);
          if (existing) {
            existing.occurrences++;
          } else {
            byKey.set(key, { display: String(raw).trim(), occurrences: 1 });
          }
        }
        if (byKey.size === 0) {
          return { addedContestants: 0, addedEntries: 0 };
        }

        const existingRows = await db
          .select({ key: contestants.key })
          .from(contestants)
          .where(and(eq(contestants.tenantId, tenantId), eq(contestants.eventId, eventId)))
          .all();
        const existingKeys = new Set(existingRows.map((r) => r.key));

        const newContestants = [...byKey.entries()]
          .filter(([key]) => !existingKeys.has(key))
          .map(([key, { display }]) => ({
            id: ulid(),
            tenantId,
            eventId,
            key,
            displayName: display,
            displaySuffix: "",
            prizeWonId: null,
          }));

        if (newContestants.length > 0) {
          await db.insert(contestants).values(newContestants);
        }

        const newEntries = [...byKey.entries()].flatMap(([key, { display, occurrences }]) =>
          Array.from({ length: occurrences }, () => ({
            id: ulid(),
            tenantId,
            eventId,
            row: { name: display },
            contestantKey: key,
          })),
        );

        if (newEntries.length > 0) {
          await db.insert(entries).values(newEntries);
        }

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
