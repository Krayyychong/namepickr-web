import type {
  auditLogs,
  contestants,
  draws,
  entries,
  events,
  licenses,
  presetRules,
  prizes,
  tenants,
  users,
} from "../server/db/schema.js";

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type License = typeof licenses.$inferSelect;
export type NewLicense = typeof licenses.$inferInsert;

export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;

export type Prize = typeof prizes.$inferSelect;
export type NewPrize = typeof prizes.$inferInsert;

export type PresetRule = typeof presetRules.$inferSelect;
export type NewPresetRule = typeof presetRules.$inferInsert;

export type Entry = typeof entries.$inferSelect;
export type NewEntry = typeof entries.$inferInsert;

export type Contestant = typeof contestants.$inferSelect;
export type NewContestant = typeof contestants.$inferInsert;

export type Draw = typeof draws.$inferSelect;
export type NewDraw = typeof draws.$inferInsert;

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
