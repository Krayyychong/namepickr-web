# Project instructions for Claude

Read `STACK.md`, `STANDARDS.md`, and `DOMAIN.md` before any work in this repo. They are the source of truth for tech choices, code conventions, and entity vocabulary. Do not invent conventions or entity names not listed there.

See `AGENTS.md` for Astro-specific dev tips.

## Package manager

pnpm. Never run `npm` or `yarn` here.

## Scripts

- `pnpm dev` — dev server on :4321
- `pnpm check` — Astro + TS type check
- `pnpm test` — Vitest
- `pnpm lint` — ESLint
- `pnpm format` — Prettier write
- `pnpm build` — production build (Cloudflare Pages)
