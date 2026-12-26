import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import { schema } from "../../server/db/schema.js";
import type { Db } from "../../server/db/index.js";

export interface TestDb {
  db: Db;
  client: Client;
  close: () => Promise<void>;
}

const MIGRATION_PATH = join(process.cwd(), "drizzle", "0000_0000_initial.sql");

export async function makeTestDb(): Promise<TestDb> {
  const client = createClient({ url: ":memory:" });
  const migration = readFileSync(MIGRATION_PATH, "utf8");

  for (const raw of migration.split("--> statement-breakpoint")) {
    const sql = raw.trim();
    if (!sql) continue;
    await client.execute(sql);
  }

  const db = drizzle(client, { schema }) as unknown as Db;
  return {
    db,
    client,
    close: async () => {
      client.close();
    },
  };
}
