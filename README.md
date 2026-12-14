# Tick

**A daily-operations platform for field and office teams.** Companies use Tick to run recurring, multi-stage work: a task starts only when its materials, equipment and people are ready, moves through a chain of stages, and leaves a full audit trail. Around that core sit work chat with voice messages, attendance by location, QR code or shared kiosk, shifts and a live field map, announcements, daily reports, and a console for the platform owner.

**Live demo:** https://tick.tick-app.workers.dev/en/demo (pick a role and look around; demo data only).

| | |
|---|---|
| ![Landing page](docs/screenshots/landing.jpg) | ![Manager console, dark mode](docs/screenshots/console-overview-dark.jpg) |
| ![Stage chain](docs/screenshots/stage-chain.jpg) | ![Live field map](docs/screenshots/field-map.jpg) |
| ![Step runner on mobile](docs/screenshots/mobile-step-runner.jpg) | ![Voice message](docs/screenshots/voice-message.jpg) |
| ![Tasks in Urdu](docs/screenshots/urdu-tasks.jpg) | ![Announcements, English dark](docs/screenshots/announcements-en-dark.jpg) |

## Highlights

- **Multi-tenant by design.** Every company-owned table carries `company_id` and Postgres Row Level Security policies. An isolation test suite tries to read and write across companies for every table and fails the build if a new table ships without a policy.
- **Business logic inside the database.** Readiness checks, stock reservation (FEFO, all-or-nothing with row locks in a fixed order), issuing, and task state transitions are atomic PL/pgSQL functions. The same state machine is mirrored in a pure TypeScript package and drives which buttons the UI shows.
- **Append-only records.** Stock movements and the audit log reject updates and deletes; the audit log is hash-chained.
- **Works offline.** An installable PWA with a service worker and IndexedDB: an outbox with idempotency keys replays actions in order when the connection returns; photos and comments are queued locally.
- **Five languages, two directions.** Arabic and Urdu (right-to-left), English, Bengali and Indonesian. No hard-coded strings; every color, font and spacing value comes from a design-token package, and CI rejects hand-written values.
- **Accessible.** Status is always color + icon + text; vibration always has a visual equivalent; automated axe checks in end-to-end tests.
- **Security.** Strict Content Security Policy, server-only service key (a bundle check fails the build if it leaks to the browser), TOTP two-factor login with recovery codes for platform admins, audited emergency access.
- **Zero running cost.** Runs entirely on free tiers: Cloudflare Workers and Supabase.

## Tech stack

| Layer | Tools |
|---|---|
| App | Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS, next-intl |
| Offline & PWA | Serwist service worker, Dexie (IndexedDB), Web Push (VAPID) |
| Database | Supabase: PostgreSQL with RLS, PL/pgSQL, pg_cron, PostGIS, Realtime, Storage, Auth (email OTP, password, Google, TOTP) |
| Maps & attendance | MapLibre GL, geofencing, QR codes, shared-device kiosk with PIN |
| Hosting | Cloudflare Workers via OpenNext, with a cron trigger for push delivery and housekeeping |
| Quality | Vitest, pgTAP, Playwright (flows, visual snapshots, axe), ESLint, Prettier, GitHub Actions |
| Monorepo | pnpm workspaces + Turborepo |

## Repository layout

```
apps/web/               Next.js PWA: field screens (mobile), console (desktop), platform admin
  app/                  routes per locale
  components/           UI components
  lib/                  server actions, offline outbox, push, Supabase clients
  e2e/                  Playwright tests
packages/
  design-tokens/        tokens -> CSS variables and Tailwind theme
  domain/               pure TypeScript: task state machine, units, schedules, FEFO
  i18n/                 messages for ar, en, ur, bn, id
  db-types/             types generated from the database schema
supabase/
  migrations/           tables, RLS policies, functions, triggers, scheduled jobs
  tests/                pgTAP tests: isolation, permissions, concurrency, audit
```

More detail in [ARCHITECTURE.md](ARCHITECTURE.md).

## Testing

- ~960 database assertions (pgTAP): tenant isolation for every table, permissions, concurrent reservations (two requests for the last unit: exactly one wins), append-only guarantees.
- Unit tests (Vitest) for the domain package and app logic.
- End-to-end tests (Playwright) for the main flows in several languages, light and dark, with visual snapshots and accessibility checks.

## Running locally

Requires Node (see `.nvmrc`), pnpm and Docker.

```bash
pnpm install
pnpm supabase start   # local Postgres, Auth, Storage and mail in Docker
pnpm env:local        # writes apps/web/.env.local from the local stack
pnpm db:reset         # migrations + demo seed
pnpm dev
```

Tests: `pnpm test`, `pnpm db:test`, `pnpm e2e`.

## License

Copyright (c) 2026 m4moayad-ship-it. All rights reserved. The code is published for viewing only; see [LICENSE](LICENSE).
