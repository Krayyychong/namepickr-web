import { eq } from "drizzle-orm";

import type { User } from "../../types/db.js";
import type { Db } from "../db/index.js";
import { users } from "../db/schema.js";
import { ulid } from "../ids.js";

export type FindOrCreateUserResult =
  | { ok: true; user: User; created: boolean }
  | { ok: false; code: "wrong_tenant" };

export async function findOrCreateUser(
  db: Db,
  input: { clerkUserId: string; email: string; tenantId: string },
): Promise<FindOrCreateUserResult> {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.clerkUserId, input.clerkUserId))
    .get();

  if (existing) {
    if (existing.tenantId !== input.tenantId) {
      return { ok: false, code: "wrong_tenant" };
    }
    return { ok: true, user: existing, created: false };
  }

  const peers = await db
    .select()
    .from(users)
    .where(eq(users.tenantId, input.tenantId))
    .all();
  const role: User["role"] = peers.length === 0 ? "admin" : "operator";

  const [row] = await db
    .insert(users)
    .values({
      id: ulid(),
      clerkUserId: input.clerkUserId,
      email: input.email,
      tenantId: input.tenantId,
      role,
    })
    .returning();
  return { ok: true, user: row, created: true };
}
