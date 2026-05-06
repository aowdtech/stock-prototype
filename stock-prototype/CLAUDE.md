# WIND CLINIC — Stock Management Prototype

## Project Identity

**Name:** wind-clinic-stock
**Purpose:** Production-grade prototype of a stock management system for WIND CLINIC, a multi-branch beauty/aesthetic clinic in Thailand.
**Status:** Prototype — single module (Stock only). No real auth, no real accounting integration. Data is real-shaped but seeded.
**Owner:** MEKICK / Aow D Tech Group

## Mission for Claude Code

Build a working stock management prototype that:

1. Demonstrates all 5 priority features end-to-end (FEFO, Multi-branch transfer, Stock count, Reorder alerts, Recall)
2. Uses production-grade patterns (immutable movement ledger, double-entry transfers, weighted average costing, row-level locking) so the prototype can graduate to real product.
3. Is deployable to Vercel with MariaDB on a separate server.
4. Has a clean, compact, white-themed UI that matches the WIND CLINIC brand direction.
5. Surfaces "what data Accounting needs" without building an Accounting module.

## How to Read This Spec Pack

Read in this order. Each spec is self-contained but cross-references the others.

| # | File | Read when |
|---|------|-----------|
| 0 | `CLAUDE.md` (this file) | First. Defines mission, stack, conventions. |
| 1 | `specs/01-domain-model.md` | Building Prisma schema or understanding data shape. |
| 2 | `specs/02-business-rules.md` | Implementing any movement, costing, FEFO, approval logic. |
| 3 | `specs/03-permissions.md` | Wiring role gates in UI and API. |
| 4 | `specs/04-site-map.md` | Building routes, sidebar, navigation. |
| 5 | `specs/05-ui-design-system.md` | Building any component or page. |
| 6 | `specs/06-pages-and-flows.md` | Building specific pages — has wireframes per page. |
| 7 | `specs/07-api-contracts.md` | Building API routes. |
| 8 | `specs/08-seed-data.md` | Seeding the database. |
| 9 | `specs/09-accounting-export.md` | Building the accounting export view. |
| 10 | `specs/10-deployment.md` | Setting up Vercel + MariaDB. |
| 11 | `specs/11-build-phases.md` | Sequencing the work into PRs. |

## Tech Stack — Locked

```
Frontend:   Next.js 15 (App Router) + TypeScript (strict)
UI:         shadcn/ui + Tailwind CSS v4
Icons:      lucide-react
Forms:      react-hook-form + zod
Tables:     @tanstack/react-table
Backend:    Next.js Route Handlers (app/api/*)
ORM:        Prisma 6
Database:   MariaDB 10.11+ (mysql provider in Prisma)
Validation: zod (shared between client + server)
Dates:      date-fns (NOT moment, NOT dayjs)
Money:      Decimal.js via Prisma.Decimal — NEVER float
Deploy:     Vercel (web) + self-hosted MariaDB
Node:       Node 20 LTS (Vercel default)
Package:    pnpm (preferred) or npm
```

**Locked decisions — do not deviate without explicit approval:**

- No Server Actions (use Route Handlers — explicit and easier to test/debug)
- No tRPC, no GraphQL — plain REST JSON
- No Redux, no Zustand — React state + URL state + server state via TanStack Query
- No CSS-in-JS — Tailwind only
- No moment.js, no dayjs — date-fns only
- No floats for money/qty — `Prisma.Decimal` end-to-end

## Core Principles

1. **Movement ledger is the source of truth.** `StockOnHand` is a materialized projection. Every state change is an immutable `StockMovement` record. Never UPDATE quantities directly without a corresponding movement.

2. **Double-entry for transfers.** A transfer is two movements: OUT at source, IN at destination, linked by `transferId`. Never single-write a transfer.

3. **Decimal everywhere.** Quantities, costs, totals — all `Prisma.Decimal`. Convert to `string` over the wire (JSON has no decimal type). Reconstruct in the client.

4. **Time is UTC in DB, Asia/Bangkok in UI.** Store `DATETIME` in UTC. Format with `Asia/Bangkok` timezone for display.

5. **Branch is mandatory context.** Almost every query must be scoped by `branchId` or explicitly cross-branch (Manager only). Do not write a stock query that omits the branch dimension.

6. **FEFO is a suggestion, not a lock.** When issuing/transferring lot-tracked items, the system pre-fills the earliest-expiring lot but the user can override with a written reason.

7. **Approval is workflow, not a flag.** An approval is a state machine: `DRAFT → PENDING → APPROVED|REJECTED → POSTED`. A movement is not effective until `POSTED`.

8. **Accounting is read-only output.** This prototype does not write to any GL. It produces a structured export (CSV + on-screen table) of journal entries that an accountant copies into their system.

## Conventions

### Identifiers

- Database PKs: `cuid()` for entities, `bigint autoincrement` for high-volume ledger tables (StockMovement)
- Human-readable codes: prefix + year + sequence
  - Goods Receipt: `GR-2026-0001`
  - Stock Issue: `SI-2026-0001`
  - Transfer: `TR-2026-0001`
  - Adjustment: `ADJ-2026-0001`
  - Count Session: `CNT-2026-0001`
  - Recall: `RCL-2026-0001`

### File / Folder Naming

```
app/
  (app)/                    # authenticated routes
    dashboard/page.tsx
    inventory/
      stock/page.tsx
      items/page.tsx
      lots/page.tsx
    movements/
      receipts/
      issues/
      transfers/
      adjustments/
    counts/
    alerts/
    recall/
    reports/
    settings/
  api/
    items/route.ts
    items/[id]/route.ts
    movements/receipts/route.ts
    ...
  login/page.tsx            # mock login

components/
  ui/                       # shadcn primitives
  stock/                    # stock-domain components
  layout/                   # shell, sidebar, topbar

lib/
  db.ts                     # prisma client singleton
  auth.ts                   # mock session
  costing.ts                # weighted average
  fefo.ts                   # lot picker
  accounting.ts             # journal entry builder
  format.ts                 # money, date, qty formatters

prisma/
  schema.prisma
  seed.ts
  migrations/
```

### Naming

- Files: `kebab-case.ts`
- React components: `PascalCase`
- Functions / variables: `camelCase`
- Constants: `SCREAMING_SNAKE_CASE`
- DB tables: `snake_case` via `@@map`, model names PascalCase
- DB columns: `snake_case` via `@map`, fields camelCase

### Money & Quantity

- Always `Prisma.Decimal` in DB (`@db.Decimal(18,4)`)
- Always `string` in JSON (use `.toString()` and `new Decimal(s)`)
- Display: `formatMoney(value, currency='THB')` and `formatQty(value, uom)`
- Currency: THB only in this prototype
- VAT: 7% Thailand standard. Stored as `boolean isVatIncluded` + `vatRate`. Computed at display time.

### Errors

- Never throw raw `Error`. Use typed errors:
  - `ValidationError` (400)
  - `AuthorizationError` (403)
  - `NotFoundError` (404)
  - `ConflictError` (409) — race conditions, duplicate codes
  - `BusinessRuleError` (422) — e.g., "insufficient stock"
- API responses follow `{ ok: true, data } | { ok: false, error: { code, message, details? } }`

### Logging

- Server: `console.info` / `console.warn` / `console.error` with structured prefixes — `[stock]`, `[movement]`, `[approval]`. No PII in logs.

## Do / Don't

### Do

- Read all 11 spec files before writing code.
- Run migrations and reseed when schema changes.
- Use `Prisma.Decimal` everywhere.
- Wrap multi-step movements in `prisma.$transaction` with `Serializable` isolation.
- Use `SELECT ... FOR UPDATE` when reading stock balance before deducting.
- Add zod validation at every API boundary — both request and response.

### Don't

- Don't UPDATE `stock_on_hand` outside of a movement-creating function.
- Don't allow self-approval (the user who created an action cannot approve it).
- Don't expose `costPrice` to Stock Officer role anywhere — UI or API.
- Don't auto-delete data. Soft-delete with `deletedAt` if needed; movements never delete.
- Don't trust client-supplied calculated totals. Recompute on server.

## Out of Scope (this prototype)

- Real authentication / SSO / MFA
- Real PO / supplier invoicing
- POS / treatment billing (the consumer of stock issues)
- Patient records / appointments
- Real accounting general ledger
- Manufacturing / BOM
- Mobile app (responsive web only)
- Email / SMS / LINE notifications (alerts shown in-app only)
- Barcode scanning hardware (manual input only)

## Done = Definition

A page or feature is "done" when:

1. UI matches the wireframe in `specs/06-pages-and-flows.md`
2. API contract matches `specs/07-api-contracts.md`
3. Permissions match `specs/03-permissions.md`
4. Business rules match `specs/02-business-rules.md`
5. Manually testable with seed data
6. Movement ledger reflects every state change
7. No `any`, no `// @ts-ignore`, no `console.log` left in committed code
8. Accounting impact (if any) appears on the Accounting Export page

## Build Phases — High Level

See `specs/11-build-phases.md` for full breakdown.

1. **Phase 1 — Foundation:** Project init, Prisma schema, seed, mock auth, layout shell
2. **Phase 2 — Read paths:** Inventory, Lot tracking, Dashboard, Reports (read-only)
3. **Phase 3 — Receipts & Issues:** Single-location movements + weighted average costing
4. **Phase 4 — Transfers:** Two-step transfer flow between branches
5. **Phase 5 — Counts:** Cycle count + variance approval
6. **Phase 6 — Alerts & Recall:** Low stock, expiring soon, lot trace, recall
7. **Phase 7 — Accounting Export:** Journal entry projection + CSV export
8. **Phase 8 — Polish:** Empty states, error states, loading states, deploy
