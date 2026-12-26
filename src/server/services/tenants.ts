import { z } from "zod";

import type { Tenant } from "../../types/db.js";
import type { Db } from "../db/index.js";
import { tenants } from "../db/schema.js";
import { ulid } from "../ids.js";

export const CreateTenantSchema = z.object({
  slug: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/, "slug must be kebab-case, 2-32 chars"),
  name: z.string().min(1).max(100),
});

export type CreateTenantInput = z.infer<typeof CreateTenantSchema>;

export async function createTenant(db: Db, input: CreateTenantInput): Promise<Tenant> {
  const [row] = await db
    .insert(tenants)
    .values({
      id: ulid(),
      slug: input.slug,
      name: input.name,
    })
    .returning();
  return row;
}
