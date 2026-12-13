# Stack

The technology choices for this project. Short, opinionated, final until a real reason shows up to change.

## Core

| Concern | Choice | Why |
|---|---|---|
| Framework | **Astro** | Static-first, cheap on Cloudflare, lets us keep existing vanilla JS picker code as-is via islands. React islands only where interactivity is needed (admin dashboard). |
| Language | **TypeScript** (strict mode) | Non-negotiable for a SaaS. Catches contract bugs between API + UI. |
| UI runtime | **React** (as Astro islands) | For interactive pages (admin, picker). Chosen over Vue/Svelte for ecosystem size. |
| Styling | **Tailwind CSS** | Utility-first, no CSS file sprawl, fast to build admin UIs. |
| Component library | **shadcn/ui** | Copy-paste React components. Not a dependency — we own the code. |

## Backend & Data

| Concern | Choice | Why |
|---|---|---|
| Runtime | **Cloudflare Pages Functions** (Workers runtime) | Same host as frontend, no cold starts, free tier generous. |
| Database | **Cloudflare D1** (SQLite) | Native to Cloudflare, free tier = 5M reads/day, enough for 100+ clients. |
| ORM | **Drizzle** | Lightweight, SQL-like, TypeScript-first. Works with D1 natively. |
| Auth | **Clerk** | Hosted auth, free up to 10k MAU, saves ~2 weeks vs. rolling our own. Swap to Lucia later if cost becomes an issue. |
| Validation | **Zod** | Shared schemas between client + server. Same schema validates form input AND API body. |
| Payments | **Stripe** (added when 3rd paying client lands) | Industry standard. Skip until actually needed. |

## Tooling

| Concern | Choice |
|---|---|
| Package manager | **pnpm** |
| Testing | **Vitest** (unit) + **Playwright** (e2e, added when flows stabilize) |
| Linting | **ESLint** + **Prettier** (default configs, no bikeshedding) |
| Git hooks | **lint-staged** + **husky** (pre-commit: format + typecheck) |
| CI | **GitHub Actions** → deploy to Cloudflare Pages |
| Env vars | `.env.local` (dev), Cloudflare dashboard (prod). Never commit secrets. |

## Deploy

- **Cloudflare Pages** (static + functions) — same as today, no migration
- Preview deploys per PR, main branch = production
- Custom domains per client stay on Cloudflare DNS

## What we explicitly ruled out (and why)

| Rejected | Why |
|---|---|
| Next.js | More complex on Cloudflare (edge runtime quirks). Astro ships less JS by default. |
| SvelteKit | Smaller ecosystem; React islands in Astro cover same ground. |
| Supabase/Firebase | Vendor lock-in beyond what Cloudflare already gives us. D1 is enough. |
| Separate API server (Hono/Express) | Premature. Pages Functions handle it. Split later if load demands. |
| Redux/Zustand (global state) | Server state → TanStack Query. UI state → React useState + Context. No global store needed until proven. |
| CSS-in-JS | Tailwind covers it. Zero-runtime, no bundle overhead. |

## When to revisit this file

Only when: a choice has caused real pain for 2+ weeks, OR we hit a scale/feature wall. Not for taste.
