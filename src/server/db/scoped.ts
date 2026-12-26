import { and, eq } from "drizzle-orm";

import type { NewEvent } from "../../types/db.js";
import { ulid } from "../ids.js";
import type { Db } from "./index.js";
import { events } from "./schema.js";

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
    },
  };
}
