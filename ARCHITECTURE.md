# Architecture

```
┌──────────────────────────────────────────────┐
│  Next.js PWA (TypeScript)                    │
│  ├─ Field screens (phone / tablet)           │
│  ├─ Console (desktop) and platform admin     │
│  ├─ Service worker (Serwist) + IndexedDB     │
│  │   (Dexie): cache, outbox, queued photos   │
│  └─ Route handlers / Server Actions          │
└──────────┬───────────────────────┬───────────┘
    HTTPS + RLS             Realtime (WebSocket)
           ▼                       ▼
┌──────────────────────────────────────────────┐
│  Supabase                                    │
│  ├─ PostgreSQL with Row Level Security       │
│  │   atomic PL/pgSQL: readiness, reserve,    │
│  │   issue, task transitions                 │
│  ├─ Auth: email OTP, password, Google, TOTP  │
│  ├─ Realtime: table changes + broadcast      │
│  ├─ Storage: photos and voice (RLS paths)    │
│  └─ pg_cron: schedules, re-checks, retention │
└──────────────────────────────────────────────┘
Hosting: Cloudflare Workers (OpenNext) + a cron trigger
```

## Why the logic lives in Postgres

The critical operations must never half-happen. Reserving stock for a task, issuing it and moving the task to its next state run as single PL/pgSQL functions inside one transaction. Row locks are always taken in the same order, so two workers competing for the last unit cannot deadlock and exactly one of them wins. pgTAP tests exercise these functions directly, including the concurrent case.

Background work uses `pg_cron` plus queue tables (such as `readiness_jobs`) read with `FOR UPDATE SKIP LOCKED`, so no separate queue service is needed.

## Tenant isolation

- Every company-owned table has `company_id uuid not null` and RLS policies for read and write.
- The user comes from the JWT (`auth.uid()`); permissions are checked by `has_permission(...)` scoped to company and branch.
- The service key is used only on the server. A build step scans the browser bundle and fails if it appears there.
- A generic isolation test walks every table with `company_id`, tries to read and write from another company, and fails if a table has no policy.

## Task state machine

```
new → checking → ready → in_progress → pending_approval → completed
          ↓  ↑                               ↓ (rejected with reason)
        blocked                          in_progress
  (any non-final state) → cancelled
```

The transition table is defined once in `packages/domain`. The same definition is enforced by the database transition function and used by the UI to decide which actions to show. "Late" is a computed flag, not a state.

## Readiness and reservation

1. Required quantities are scaled to the task size, with unit conversion.
2. Available = on hand − reserved for other tasks − expired.
3. Equipment, cleanliness and the assignee's documents are checked too.
4. Stock is reserved first-expired-first-out, all or nothing. On a shortage the task is blocked, shortage requests are raised and the task chat gets a system message.
5. A trigger on stock movements queues blocked tasks for a re-check, so they unblock on their own when stock arrives.

## Offline

- IndexedDB holds the worker's tasks, steps, templates, recent chats and items.
- Every write goes through an outbox with an idempotency key (UUIDv7), replayed in order when the connection returns; the server returns the same result for a repeated key.
- Photos are compressed and stored locally with time, location and a SHA-256 hash, then uploaded later.
- Actions that need the server's answer (readiness, start, approve, override) need a connection on purpose, and the UI explains why.

## Audit

`stock_movements` and `audit_log` are append-only: no update or delete grants, plus a trigger that rejects them. The audit log is hash-chained (`prev_hash` → `hash`).

## Notifications

Web Push with VAPID keys, sent from the Worker's cron trigger. Payloads carry no sensitive data. Urgent alerts also show a sound (if enabled), vibration and a visible red banner.

## Maps and attendance

MapLibre GL with free OpenFreeMap tiles. Sites are geofenced (center + radius), checked in SQL, and low-accuracy fixes are rejected. Attendance can also use a rotating QR code or a shared kiosk device with a personal PIN.
