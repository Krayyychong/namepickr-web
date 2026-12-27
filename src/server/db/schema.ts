import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";

import type { ColumnMapping, Row } from "../../lib/picker/types.js";

const createdAt = () =>
  integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

export const tenants = sqliteTable(
  "tenants",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    logoUrl: text("logo_url"),
    primaryColor: text("primary_color"),
    accentColor: text("accent_color"),
    fontKey: text("font_key"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tenants_slug_uq").on(t.slug)],
);

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    clerkUserId: text("clerk_user_id").notNull(),
    email: text("email").notNull(),
    role: text("role", { enum: ["admin", "operator"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("users_clerk_user_id_uq").on(t.clerkUserId),
    index("users_tenant_id_idx").on(t.tenantId),
  ],
);

export const licenses = sqliteTable(
  "licenses",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    plan: text("plan").notNull(),
    status: text("status", { enum: ["active", "expired", "cancelled"] }).notNull(),
    maxEventsPerMonth: integer("max_events_per_month").notNull(),
    maxEntriesPerEvent: integer("max_entries_per_event").notNull(),
    features: text("features", { mode: "json" }).$type<string[]>().notNull().default([]),
    expiresAt: integer("expires_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("licenses_tenant_id_idx").on(t.tenantId)],
);

export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    title: text("title").notNull().default(""),
    columnMapping: text("column_mapping", { mode: "json" }).$type<ColumnMapping | null>(),
    status: text("status", { enum: ["setup", "live", "done"] })
      .notNull()
      .default("setup"),
    entryMode: text("entry_mode", { enum: ["weighted", "uniform"] })
      .notNull()
      .default("weighted"),
    currentPrizeIndex: integer("current_prize_index").notNull().default(0),
    currentBatchIndex: integer("current_batch_index").notNull().default(0),
    completedAt: integer("completed_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("events_tenant_id_idx").on(t.tenantId)],
);

export const prizes = sqliteTable(
  "prizes",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    quantity: integer("quantity").notNull(),
    defaultBatchSize: integer("default_batch_size").notNull().default(1),
    orderIndex: integer("order_index").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("prizes_event_order_uq").on(t.eventId, t.orderIndex),
    index("prizes_tenant_id_idx").on(t.tenantId),
  ],
);

export const presetRules = sqliteTable(
  "preset_rules",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    matchPrize: text("match_prize").notNull(),
    names: text("names", { mode: "json" }).$type<string[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("preset_rules_event_id_idx").on(t.eventId)],
);

export const entries = sqliteTable(
  "entries",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    row: text("row", { mode: "json" }).$type<Row>().notNull(),
    contestantKey: text("contestant_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("entries_event_id_idx").on(t.eventId),
    index("entries_event_contestant_idx").on(t.eventId, t.contestantKey),
  ],
);

export const contestants = sqliteTable(
  "contestants",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    key: text("key").notNull(),
    displayName: text("display_name").notNull(),
    displaySuffix: text("display_suffix").notNull().default(""),
    prizeWonId: text("prize_won_id").references(() => prizes.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("contestants_event_key_uq").on(t.eventId, t.key),
    index("contestants_tenant_id_idx").on(t.tenantId),
  ],
);

export const draws = sqliteTable(
  "draws",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    prizeId: text("prize_id")
      .notNull()
      .references(() => prizes.id),
    batchIndex: integer("batch_index").notNull(),
    winnerContestantKeys: text("winner_contestant_keys", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => users.id),
    drawnAt: integer("drawn_at", { mode: "timestamp" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("draws_event_id_idx").on(t.eventId),
    index("draws_prize_id_idx").on(t.prizeId),
  ],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    drawId: text("draw_id")
      .notNull()
      .references(() => draws.id),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => users.id),
    timestamp: integer("timestamp", { mode: "timestamp" }).notNull(),
    randomSource: text("random_source").notNull(),
    poolHash: text("pool_hash").notNull(),
    winnerKeys: text("winner_keys", { mode: "json" }).$type<string[]>().notNull(),
    presetWinnerKeys: text("preset_winner_keys", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("audit_logs_draw_id_uq").on(t.drawId),
    index("audit_logs_event_id_idx").on(t.eventId),
  ],
);

export const schema = {
  tenants,
  users,
  licenses,
  events,
  prizes,
  presetRules,
  entries,
  contestants,
  draws,
  auditLogs,
};
