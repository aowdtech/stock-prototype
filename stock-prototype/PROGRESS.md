# WIND CLINIC Stock Prototype — Build Progress

> Read this file at the start of every session to know where to resume.
> Update checkboxes immediately after each phase is committed.

---

## Phase 1 — Foundation

- [x] Next.js 15 project initialized (TypeScript strict)
- [x] shadcn/ui + Tailwind v4 installed and configured
- [x] Prisma schema matches `specs/01-domain-model.md` — db push runs clean (MariaDB)
- [x] `pnpm db:seed` seeds: 4 branches, 32 items, 5 users, reorder rules, lots, current stock state
- [x] Mock auth: `lib/auth.ts` reads `wind_stock_session` cookie
- [x] Layout shell: Sidebar + Topbar render
- [x] `/login` — user picker, sets cookie, redirects to `/dashboard`
- [x] `/logout` — clears cookie, redirects to `/login`
- [x] `/dashboard` — placeholder "Phase 1 — shell ready"
- [x] Manager sees Approvals + Settings in sidebar; Officer does not
- [x] Officer's topbar shows branch locked (no switcher)
- [x] `pnpm dev` starts without errors
- [x] TypeScript strict passes (no errors)
- [x] **Committed & pushed:** main branch (initial scaffold + Phase 1)

---

## Phase 2 — Read Paths

- [x] Dashboard KPIs + recent movements + alerts feed (live DB)
- [x] Stock Overview list — filters by category, status, branch (Manager)
- [x] URL state survives reload on all filter pages
- [x] Lot tracking page — FEFO-ordered, severity colors (expired/critical/warning/healthy)
- [x] Item Master list (read-only)
- [x] Combined movements ledger with filters
- [x] Per-item movement ledger (running balance) — via /inventory/stock/[itemId]
- [x] Alerts hub — low-stock + expiring tabs
- [x] Reorder Rules view (Manager only, read-only)
- [x] Officer sees no cost values — confirmed via API test
- [x] Pagination works on all list pages
- [x] Empty states render when filters yield no results
- [x] Write buttons rendered disabled with tooltip "Phase 3+"
- [x] Lint + typecheck pass
- [x] **Committed & pushed:** branch `feat/phase-2-read-paths`

---

## Phase 3 — Receipts & Issues

- [x] Goods Receipt list, create form, detail page — posts immediately
- [x] Creating receipt for new lot: creates Lot + RECEIPT movement + increments stock
- [x] Creating receipt for existing lot: adds to existing lot qty
- [x] Weighted average cost recomputes: `(oldQty × oldAvg + newQty × newCost) / totalQty`
- [x] Stock Issue list, create form, detail page
- [x] Issue under ฿3,000 by Officer — auto-posts
- [x] Issue over ฿3,000 by Officer — enters PENDING_APPROVAL, no stock change
- [x] FEFO picker pre-selects earliest-expiring lot
- [x] Officer can override FEFO with reason (reason stored)
- [x] Issuing more than available qty returns INSUFFICIENT_STOCK error
- [x] Approval inbox (Manager) — badge with count
- [x] Manager can approve or reject; approval posts movement
- [x] Manager cannot approve own request (UI hidden + server enforced)
- [x] Re-validation on approval if stock changed since request
- [x] Two simultaneous issues against same balance — one succeeds, one fails cleanly
- [x] Lint + typecheck pass
- [ ] **Committed & pushed:** branch `feat/phase-3-receipts-issues`

---

## Phase 4 — Transfers

- [x] Transfer list, create form (Draft), Ship, Receive screen, Detail page
- [x] Draft transfer does not affect stock
- [x] Shipping deducts from source
- [x] Receiving with matching qty completes transfer + adds to destination
- [x] Receiving with lower qty triggers DISCREPANCY; partial qty added to destination
- [x] source stock + destination stock + in-transit = original total at every state
- [x] Manager resolves discrepancy "Lost in transit" → Adjustment auto-created
- [x] Destination average cost recalculates correctly on receive
- [ ] Transfer does NOT appear in Accounting Export journal table
- [x] Lint + typecheck pass
- [ ] **Committed & pushed:** branch `feat/phase-4-transfers`

---

## Phase 5 — Counts

- [x] Count session list, create page, count screen, review page
- [x] New session snapshots `StockOnHand` correctly
- [x] Blind toggle hides systemQty in counter UI
- [x] Variance >5% or >฿1,000 flags `needsRecount`
- [x] Manager review shows variances grouped by recount-needed
- [x] Approving session creates Adjustment + AdjustmentLines + posts movements
- [x] Rejected lines don't create movements
- [x] Standalone Adjustment works through same approval flow
- [x] Adjustment requires note (min 20 chars) before submission
- [x] Lint + typecheck pass
- [ ] **Committed & pushed:** branch `feat/phase-5-counts`

---

## Phase 6 — Alerts & Recall

- [x] PO Suggestions page — grouped by supplier, with CSV export
- [x] PO Suggestion CSV correct and downloadable
- [x] Recall list, create form (Manager), detail page with lot trace
- [x] Initiating recall: sets `Lot.status = RECALLED` + creates RecallTrace per branch
- [x] Recalled lots excluded from FEFO suggestions
- [x] Lot trace returns upstream (supplier/receipt), current (per-branch qty), downstream (issued)
- [x] Resolving recall sets status RESOLVED + records resolver + note
- [x] Lint + typecheck pass
- [x] **Committed & pushed:** branch `feat/phase-6-alerts-recall`

---

## Phase 7 — Accounting Export

- [ ] `/reports/accounting-export` — month picker, summary cards, journal table, reconciliation
- [ ] CSV download — UTF-8 with BOM, balanced
- [ ] Accounting export for May 2026 — sum debits = sum credits
- [ ] Receipts with VAT → 3-line entries (Inventory + VAT + AP)
- [ ] Issues → 2-line entries (COGS + Inventory)
- [ ] Adjustments map correctly per reason
- [ ] Transfers appear in informational section only (not journal)
- [ ] Reconciliation: opening + receipts - COGS ± adjustments = closing
- [ ] Slow-moving + shrinkage reports (Manager only)
- [ ] Stock valuation report
- [ ] Officer accessing this page → 403
- [ ] Lint + typecheck pass
- [ ] **Committed & pushed:** branch `feat/phase-7-accounting`

---

## Phase 8 — Polish & Deploy

- [ ] Loading skeletons on every list + detail page
- [ ] Empty states with primary actions on all pages
- [ ] Error boundaries on every route group
- [ ] Toast notifications for all mutations (success / warning / error)
- [ ] Mobile/tablet: sidebar collapses to drawer, tables scroll horizontally
- [ ] Vercel project created and linked
- [ ] Production MariaDB migration ran cleanly
- [ ] All 5 priority features demonstrable on live URL:
  - [ ] FEFO
  - [ ] Multi-branch transfer
  - [ ] Stock count
  - [ ] Reorder alerts
  - [ ] Recall
- [ ] No `any`, no `// @ts-ignore`, no `console.log` in committed code
- [ ] Lint + typecheck pass
- [ ] README updated with run/deploy instructions
- [ ] **Committed & pushed:** branch `main` (production)
