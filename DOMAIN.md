# Domain

The multi-tenant lucky-draw model. Names and relationships that every
schema, API, validator, and component must use. Change this file first,
then migrate callers in one wave.

This doc defines **vocabulary and invariants**, not storage specifics.
Column types, nullability, indexes, migration order, and auth role
matrices live in the schema and in SECURITY.md (future).

## Entities

### Tenant
An event-planning company that bought a license. Isolation boundary for
every other entity. Logo, primary color, accent color, display font
(from an approved allowlist), subdomain slug.

Fields: `id`, `slug`, `name`, `logoUrl`, `primaryColor`, `accentColor`,
`fontKey`, `createdAt`.

Invariant: `slug` is unique, kebab-case, lowercase, used in URLs.

### User
A person who logs in on behalf of a Tenant. Backed by Clerk. Two roles.

Fields: `id`, `tenantId`, `clerkUserId`, `email`, `role`, `createdAt`.

Roles:
- `admin`: creates Events, uploads participant lists, defines Prizes
  and PresetRules.
- `operator`: runs an Event live. Can draw batches, undo the last
  batch, download winners. Cannot see or edit PresetRules.

Invariant: an `operator` MUST NOT be able to read `preset_rules` for
their own tenant. Enforced at the query boundary, not the UI.

### License
The paid access record for a Tenant. Expiry, plan tier, usage limits,
unlocked features. Checked on every Event create and every Draw.

Fields: `id`, `tenantId`, `plan`, `status`, `maxEventsPerMonth`,
`maxEntriesPerEvent`, `features` (array of feature keys), `expiresAt`,
`createdAt`.

Invariant: at most one `active` License per Tenant at any moment. The
presence of a key in `features` unlocks the corresponding capability
for the tenant. Default is an empty array — base plan only.

Known feature keys:

| Key | Unlocks |
|---|---|
| `presets` | PresetRule entity, "Manual vs Random" prize toggle, preset UI and API. See the PresetRule section for enforcement. |

### Event
One lucky-draw session owned by a Tenant. Has a column mapping, zero or
more Prizes, PresetRules, Entries, and the derived Contestants.

Fields: `id`, `tenantId`, `title`, `columnMapping`, `status`,
`entryMode`, `currentPrizeIndex`, `currentBatchIndex`, `createdAt`,
`completedAt`.

Status: `setup | live | done`.

Entry mode: `weighted | uniform`.
- `weighted` (default): a contestant with N upload rows receives N
  Entries. Duplicates in the input raise the contestant's odds.
  Matches classic raffle semantics where each ticket is one entry.
- `uniform`: a contestant gets exactly one Entry regardless of upload
  duplicates. The first-seen row per contestant key becomes the entry;
  later duplicates are dropped. Odds are uniform across the pool.

Invariants:
- Once `status = done`, no Draw may be added, no Entry may be
  inserted or removed.
- Changing `entryMode` affects **future** uploads only. Existing
  Entries are not retroactively rewritten.

### Prize
A prize within an Event. Quantity, default batch size, display name.

Fields: `id`, `tenantId`, `eventId`, `name`, `description`, `quantity`,
`defaultBatchSize`, `orderIndex`, `createdAt`.

Invariant: `orderIndex` is unique per Event. The picker draws in this
order.

### PresetRule
Per-Event preset-winner rule. Exists only for Tenants whose active
License has `'presets'` in `features`. Hidden from `operator` role
regardless of the feature flag. Substring match on
`prize.name + ' ' + prize.description` (case-insensitive).

Fields: `id`, `tenantId`, `eventId`, `matchPrize`, `names`, `createdAt`.

Invariants:
- Only an `admin` can read, create, update, or delete.
- Row creation MUST fail when the tenant's active License lacks
  `'presets'` in `features`. Enforced at three layers: UI does not
  render the setup section, API returns 403 `feature-not-enabled`, and
  `tenantScopedDb(tenantId, license)` does not expose a `.presetRules`
  namespace. Defense in depth.

The picker library in `src/lib/picker` does not check the feature
flag. It treats presets as data: when `state.presets` is `[]`, the
preset branch is a no-op. The feature gate lives upstream only.

### Entry
One raw row from a tenant-uploaded CSV or XLSX for one Event. A
participant with N tickets in the draw has N Entries. Weighted draws
work because of this.

Fields: `id`, `tenantId`, `eventId`, `row` (JSON blob of the original
columns), `contestantKey`, `createdAt`.

Invariant: an Entry references exactly one Contestant via
`contestantKey`.

### Contestant
A deduped person derived from the Entries of one Event. The dedup key is
`buildContestantKey(row, identityColumns)` from
`src/lib/picker/identity.ts`.

Fields: `id`, `tenantId`, `eventId`, `key`, `displayName`,
`displaySuffix`, `prizeWonId`, `createdAt`.

Invariant: `(eventId, key)` is unique. `prizeWonId` is `null` or
references a Prize in the same Event.

### Draw
A single call to `drawBatch`. Records the batch of winners for one
Prize at one point in time.

Fields: `id`, `tenantId`, `eventId`, `prizeId`, `batchIndex`,
`winnerContestantKeys` (array), `drawnAt`, `actorUserId`.

Invariant: a Draw is append-only. "Undo last batch" creates a new Draw
with a reversal flag, not a delete. (Deferred decision: may change in
a future PR once the schema is drafted. Flag in SECURITY.md if that
weakens the audit trail.)

### AuditLog
Fairness receipt for every Draw. Immutable, append-only. Tenants view
it in the admin dashboard to prove a draw was clean.

Fields: `id`, `tenantId`, `eventId`, `drawId`, `actorUserId`,
`timestamp`, `randomSource` (constant: `"crypto.getRandomValues"`),
`poolHash` (hash of sorted eligible contestantKeys before the draw),
`winnerKeys`, `presetWinnerKeys` (empty if none), `createdAt`.

Invariant: never deleted, never updated. One per Draw.

## Relationships

```
Tenant 1──* User
Tenant 1──1 License (one active at a time)
Tenant 1──* Event

Event  1──* Prize
Event  1──* PresetRule
Event  1──* Entry
Event  1──* Contestant
Event  1──* Draw
Event  1──* AuditLog

Prize  1──* Draw
Draw   1──1 AuditLog
Entry  *──1 Contestant       (via (eventId, contestantKey))
```

## Multi-tenancy rule

**Every row in every table has a `tenantId` column. Every query filters
by the current session's `tenantId`. No exceptions.**

Enforcement, in order of trust:

1. Drizzle wrapper in `src/server/db/` exposes a `tenantScopedDb(tenantId)`
   client that appends `where tenant_id = $tenantId` to every select,
   update, and delete. Raw db access is forbidden outside this file.
2. Zod schemas at API boundaries parse the Clerk session and extract
   `tenantId`. No endpoint reads `tenantId` from the request body.
3. ESLint rule or test asserts that `server/db/schema.ts` tables all
   include `tenantId`.

A cross-tenant JOIN is a bug. There is no admin path to cross tenants
from the app. Platform ops goes through the console.

## In-memory vs persistence types

Two layers, same vocabulary.

| Layer | Where | Types |
|---|---|---|
| In-memory (pure picker) | `src/lib/picker/types.ts` | `PickerState`, `Entry`, `Contestant`, `Prize`, `PresetRule`, `DrawnBatch`, `DrawResult` |
| Persistence (server) | `src/server/db/schema.ts` (future) | `Event`, `Entry`, `Contestant`, `Prize`, `PresetRule`, `Draw`, `AuditLog`, `Tenant`, `User`, `License` |

The picker types are the computation shape. They have no `id`,
`tenantId`, or `createdAt`. The persistence types wrap them with those
fields. When an Event loads, the server reads its Prizes, Entries,
Contestants, and PresetRules from DB and constructs a `PickerState` for
the picker functions to operate on. After each `drawBatch`, the server
writes a Draw row, an AuditLog row, and updates the affected
Contestants.

The picker library never imports from `src/server`. The server imports
from `src/lib/picker`.

## Naming

| Thing | Convention | Example |
|---|---|---|
| DB table | snake_case plural | `preset_rules`, `audit_logs` |
| DB column | snake_case | `tenant_id`, `created_at` |
| TS type / interface | PascalCase singular | `Event`, `AuditLog` |
| TS field | camelCase | `tenantId`, `createdAt` |
| ID value | ULID (26 chars, sortable) | `01HWXYZ...` |
| API route | kebab-case plural | `/api/events`, `/api/preset-rules` |

Field names stay identical across the TS persistence type and the API
response. Drizzle produces `camelCase` TS from `snake_case` DB columns
via its column mapper.

## What this doc does not define

- Column types, nullability, defaults, indexes (schema PR).
- Auth role matrix details beyond `admin` and `operator` (SECURITY.md).
- API endpoint shapes and Zod schemas (per-feature PR).
- Migration order (schema PR).
- Billing and Stripe wiring (deferred per STACK.md).
- Live-event offline resilience (RUNBOOK.md, future).
- i18n or locale handling (deferred).

## When this file changes

Change DOMAIN.md **first**. Then the Drizzle schema. Then every caller
that uses the old name, in one wave. Per
`principle-migrate-callers-then-delete-legacy-apis` — no compatibility
layer, migrate and delete together.

Add a new entity only when a real feature needs it. Removing an entity
requires an explicit migration PR. Renaming an entity is a sweep PR
that touches every file at once.
