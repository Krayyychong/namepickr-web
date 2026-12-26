# Standards

How we write code in this repo. One page. If a rule isn't here, it doesn't exist — don't invent conventions mid-task.

## Folder structure

```
src/
├── pages/              # Astro routes — file path = URL path
│   ├── index.astro     # "/"
│   ├── login.astro     # "/login"
│   ├── admin/
│   │   ├── index.astro         # "/admin"
│   │   └── clients/[id].astro  # "/admin/clients/:id"
│   ├── pick/[slug].astro       # "/pick/:slug" — client-facing picker
│   └── api/            # Pages Functions = API endpoints
│       ├── license/check.ts    # GET /api/license/check
│       └── events/index.ts     # POST /api/events
├── components/         # Reusable UI
│   ├── ui/             # Primitives (Button, Input, Dialog) — shadcn/ui lives here
│   └── <feature>/      # Feature-specific (picker/, admin/, auth/)
├── lib/                # Shared logic usable on client AND server (pure, no I/O)
│   ├── picker/         # Picking algorithm, identity, state machine
│   ├── validators/     # Zod schemas
│   └── utils.ts        # Tiny generic helpers
├── server/             # Server-only code. NEVER imported by client components.
│   ├── db/             # Drizzle client + schema
│   ├── services/       # Business logic (createClient, grantLicense, etc.)
│   └── auth.ts         # Clerk server helpers
├── hooks/              # React hooks (client-only)
├── types/              # Shared TS types (api responses, domain models)
└── styles/
    ├── tokens.css      # Design tokens (colors, fonts, spacing, radii) — single source of truth
    └── globals.css     # Imports tokens.css, Tailwind directives, site-wide defaults
```

**Rules:**
- `lib/` must be side-effect-free. No DOM, no DB, no `fetch`. Pure functions only.
- `server/` must never appear in a client-side import tree. If TS lets it slip through, add an ESLint rule.
- Feature code lives in `components/<feature>/` + `lib/<feature>/`. One feature = one folder on each side.
- **All colors, font sizes, radii, shadows come from `tokens.css`.** Never hardcode a hex or `px` value in a component. If a token is missing, add it to `tokens.css` first, then use it.
- **Per-tenant branding** goes in `tokens.css` under `[data-tenant="<name>"]` selectors. Never per-tenant CSS inside components.

## Naming

| Thing | Convention | Example |
|---|---|---|
| Files (components) | `PascalCase.tsx` | `WinnerCard.tsx` |
| Files (everything else) | `kebab-case.ts` | `license-check.ts` |
| Folders | `kebab-case` | `admin-dashboard/` |
| React components | `PascalCase` | `WinnerCard` |
| Functions, variables | `camelCase` | `drawWinner()` |
| Constants | `SCREAMING_SNAKE_CASE` | `MAX_BATCH_SIZE` |
| Types, interfaces | `PascalCase` | `type Winner = {...}` |
| Zod schemas | `PascalCase` + `Schema` suffix | `WinnerSchema` |
| API route handlers | `GET`, `POST`, `PUT`, `DELETE` (named exports) | `export async function POST(...)` |

**Boolean names:** always a question — `isActive`, `hasExpired`, `canDraw`. Never `active`, `expired`, `draw`.

## Component vs lib vs server — decision tree

- Renders UI? → `components/`
- Pure logic, no I/O, usable anywhere? → `lib/`
- Touches DB, secrets, or external APIs? → `server/`
- Reusable stateful React logic? → `hooks/`

If you can't decide in 10 seconds, it goes in `lib/`.

## Errors

- **API routes:** always return `{ ok: false, error: { code, message } }` for failures, `{ ok: true, data }` for success. Never throw past the route boundary.
- **Client code:** throw freely inside handlers, catch at the UI layer, show a toast. Don't swallow errors silently.
- **Server services:** throw domain errors (`new LicenseExpiredError()`), let the API route translate to HTTP.
- No `catch (e) {}` empty blocks. Ever. If you need to ignore, name it: `catch { /* intentional: X */ }`.

## Testing

- **Unit tests** (Vitest): everything in `lib/` must have tests. Pure functions, no excuses.
- **Integration tests** (Vitest + in-memory libSQL): API routes and services. The harness lives at `src/lib/test/db.ts` — spins up `:memory:` libSQL, replays `drizzle/*.sql`, returns a drizzle client cast to `Db`. Handlers receive `locals.db` and `locals.env`, which tests inject directly.
- **E2E** (Playwright): added later. Only for critical user flows (login → run event → see result).
- Test file sits next to source: `picker.ts` + `picker.test.ts`. Exception for `src/pages/`: Astro treats every file there as a route, so test files must be prefixed with `_` (e.g. `_tenants.test.ts`). Vitest's glob picks them up; Astro ignores anything starting with `_`.
- No snapshot tests for anything that isn't literally serialized output.

## Comments

Default to none. Write a comment only when WHY is non-obvious. Never comment WHAT — the name should say it.

```ts
// ❌ Bad
// Decrements the credit counter
decrementCredits()

// ✅ Good (explains a non-obvious constraint)
// Clerk's free tier has 10k MAU; we track usage here to pre-warn before the cliff.
trackMonthlyActiveUser(userId)
```

## Git

- **Branch names:** `feat/<short-desc>`, `fix/<short-desc>`, `chore/<short-desc>`
- **Commit messages:** [Conventional Commits](https://www.conventionalcommits.org/). `feat:`, `fix:`, `chore:`, `refactor:`, `docs:`, `test:`
- Commit present-tense, imperative: `feat: add license-check endpoint`, not `added` or `adds`
- One logical change per commit. Don't bundle unrelated fixes.
- PR title = commit message style. PR description = *why*, not *what* (the diff shows what).

## Environment & secrets

- `.env.example` committed with placeholder keys. `.env.local` gitignored.
- All env vars typed via `src/lib/env.ts` (Zod-validated at startup). Crash loud if missing.
- Never log secrets. Never put them in client code (TS won't stop you — reviewer must).

## When this file changes

- Add a new rule only when you hit the same problem twice.
- Remove a rule the moment it's being worked around more than followed.
- Rules are scoped to this repo. Don't copy-paste from other projects without reading them again.
