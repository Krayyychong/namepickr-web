import { readdirSync, readFileSync } from "node:fs";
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

const MIGRATION_DIR = join(process.cwd(), "drizzle");

function migrationFiles(): string[] {
  return readdirSync(MIGRATION_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

export async function makeTestDb(): Promise<TestDb> {
  const client = createClient({ url: ":memory:" });

  for (const file of migrationFiles()) {
    const sqlText = readFileSync(join(MIGRATION_DIR, file), "utf8");
    for (const raw of sqlText.split("--> statement-breakpoint")) {
      const sql = raw.trim();
      if (!sql) continue;
      await client.execute(sql);
    }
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
