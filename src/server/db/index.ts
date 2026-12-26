import { drizzle } from "drizzle-orm/d1";

import { schema } from "./schema.js";

export type Db = ReturnType<typeof getDb>;

export function getDb(d1: D1Database) {
  return drizzle(d1, { schema });
}

export { schema };
export * as tables from "./schema.js";
