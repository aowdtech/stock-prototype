# WIND CLINIC — Stock Management Prototype

Production-grade stock management prototype for WIND CLINIC — a multi-branch beauty/aesthetic clinic in Thailand.
Built with Next.js 15, Prisma 6, MariaDB, shadcn/ui.

## Quick Start (Development)

**Prerequisites:** Node 20, pnpm, MariaDB 10.11+

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment
cp .env.example .env
# Edit .env: set DATABASE_URL to your MariaDB connection string

# 3. Run migrations and seed
pnpm db:migrate   # or: npx prisma migrate dev
pnpm db:seed      # seeds 4 branches, 32 items, 5 users, lots, stock

# 4. Start dev server
pnpm dev          # http://localhost:3000
```

Then open `http://localhost:3000/login` and pick a user to log in as.

## Environment Variables

```env
# .env
DATABASE_URL="mysql://user:password@localhost:3306/wind_stock"
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start dev server (localhost:3000) |
| `pnpm build` | Build for production |
| `pnpm start` | Start production server |
| `pnpm lint` | Run ESLint |
| `pnpm tsc --noEmit` | Type-check without emitting |
| `pnpm db:migrate` | Run Prisma migrations |
| `pnpm db:seed` | Seed the database |
| `pnpm db:studio` | Open Prisma Studio |

## Deployment (Vercel + MariaDB)

1. **Database** — Provision MariaDB 10.11+ on your server. Run `pnpm db:migrate` against production DB.
2. **Vercel** — Import the repo, set `DATABASE_URL` in Environment Variables.
3. **Build command:** `pnpm build` | **Output:** `.next`

See `specs/10-deployment.md` for full infrastructure details.

## Test Users (seed data)

| Name | Role | Branch |
|------|------|--------|
| Aow Manager | Branch Manager | All branches |
| Nong Officer | Stock Officer | Sukhumvit |
| Mint Officer | Stock Officer | Thonglor |
| Bank Officer | Stock Officer | Ekkamai |

---

## Spec Pack

Self-contained spec for Claude Code to build a working stock management prototype for WIND CLINIC.

## How to Use

1. **Read `CLAUDE.md` first** — defines mission, stack, conventions.
2. **Read the specs in order** (01 through 11) — each one is referenced from CLAUDE.md.
3. **Use `wireframes/` for visual reference** — open the HTML files in a browser to see layout, density, and visual hierarchy.
4. **Build phase by phase** — see `specs/11-build-phases.md` for sequencing.

## Files

```
CLAUDE.md                     Master entry point — start here.

specs/
  01-domain-model.md          Prisma schema and entity relationships.
  02-business-rules.md        Movement, costing, FEFO, approval logic.
  03-permissions.md           Two roles, hardcoded permissions.
  04-site-map.md              All routes and sidebar structure.
  05-ui-design-system.md      Colors, density, components, patterns.
  06-pages-and-flows.md       Per-page specs (references wireframes).
  07-api-contracts.md         Every API endpoint with zod schemas.
  08-seed-data.md             Realistic seed for all 5 features.
  09-accounting-export.md     Journal entry mapping and CSV export.
  10-deployment.md            MariaDB + Vercel setup.
  11-build-phases.md          8 phases, each PR-sized.

wireframes/
  _styles.css                 Shared CSS for all wireframes.
  00-shell.html               Sidebar + topbar reference.
  01-dashboard.html           KPIs, recent movements, alerts.
  02-stock-overview.html      Main stock table.
  03-lot-tracking.html        FEFO ordered list.
  04-receipt-create.html      Goods Receipt form.
  05-issue-create.html        Stock Issue form with FEFO override.
  06-transfer.html            Transfer in IN_TRANSIT, receive form.
  07-count.html               Counting screen with blind toggle.
  08-alerts.html              Alerts hub.
  09-recall-trace.html        Lot trace tool.
  10-accounting-export.html   Journal entries + reconciliation.
```

## Tech Stack — Locked

- **Frontend:** Next.js 15 (App Router) + TypeScript strict
- **UI:** shadcn/ui + Tailwind CSS v4 + lucide-react
- **Forms:** react-hook-form + zod
- **Tables:** @tanstack/react-table
- **Backend:** Next.js Route Handlers
- **ORM:** Prisma 6
- **Database:** MariaDB 10.11+ (mysql provider)
- **Money:** Prisma.Decimal (no floats)
- **Dates:** date-fns
- **Deploy:** Vercel + self-hosted MariaDB

## Five Priority Features

1. **FEFO** — Lot/expiry tracking with first-expired-first-out picking.
2. **Multi-branch transfer** — Two-step ship/receive with discrepancy resolution.
3. **Stock count** — Cycle counts with blind mode and variance approval.
4. **Reorder alerts** — Low stock detection + PO suggestions.
5. **Recall** — Lot trace and quarantine workflow.

## Two Roles

- **Stock Officer** — day-to-day, single branch, no cost visibility.
- **Branch Manager** — cross-branch, approves issues over ฿3,000 and all adjustments, sees all costs.

## Out of Scope

- Real authentication (mock cookie session only)
- Real PO / supplier invoicing
- POS / treatment billing integration
- Patient records
- Real accounting GL (read-only journal export only)
- Manufacturing / BOM
- Mobile app (responsive web only)
- Email / SMS / LINE notifications
- Barcode hardware
