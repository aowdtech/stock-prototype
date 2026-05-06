# 11 — Build Phases

## Purpose

Sequence the work into PR-sized chunks. Each phase is a coherent slice that can be independently tested and demoed. Later phases depend on earlier ones; do not skip ahead.

Each phase lists: **deliverables**, **files to create/touch**, **acceptance criteria** (what "done" looks like), and **explicit non-goals** (so you don't scope-creep).

---

## Phase 1 — Foundation

**Goal:** A boot-able Next.js app with database, schema, seed, mock auth, layout shell, login.

### Deliverables

- Next.js 15 project initialized with TypeScript strict mode.
- shadcn/ui installed with the components listed in `05-ui-design-system.md`.
- Tailwind CSS v4 configured; design tokens (color, radius, fonts) wired up.
- Prisma schema matches `01-domain-model.md`. First migration runs cleanly against MariaDB.
- Seed script produces all data described in `08-seed-data.md`. Re-runnable via `pnpm db:reset`.
- Mock auth: `lib/auth.ts` reads `wind_stock_session` cookie, returns Session.
- Layout shell `(app)/layout.tsx` with Sidebar + Topbar (no working navigation yet — just visual).
- `/login` page with user picker. Submitting sets cookie, redirects to `/dashboard`.
- `/logout` route clears cookie.
- `/dashboard` page renders an empty placeholder ("Phase 1 — shell ready").

### Files

```
package.json
pnpm-lock.yaml
tsconfig.json
next.config.ts
tailwind.config.ts
postcss.config.mjs
.env.example
.eslintrc.json (or eslint.config.mjs)
prettier.config.mjs

prisma/schema.prisma
prisma/seed.ts
prisma/migrations/000_init/...

app/globals.css
app/layout.tsx
app/(auth)/login/page.tsx
app/(app)/layout.tsx
app/(app)/dashboard/page.tsx
app/api/auth/login/route.ts
app/api/auth/logout/route.ts
app/api/auth/me/route.ts

components/ui/* (shadcn primitives)
components/layout/sidebar.tsx
components/layout/topbar.tsx
components/layout/user-menu.tsx
components/layout/branch-switcher.tsx
components/stock/role-gate.tsx

lib/db.ts
lib/auth.ts
lib/scope.ts
lib/permissions.ts
lib/response.ts
lib/errors.ts
lib/format.ts
lib/url-state.ts
```

### Acceptance criteria

- [ ] `pnpm dev` starts without errors.
- [ ] `pnpm db:reset` completes and seed produces 4 branches, 32 items, 5 users, all reorder rules, ~12 weeks of historical movements, and the current-state triggers.
- [ ] Visiting `/` redirects to `/login`.
- [ ] Login dropdown lists all 5 seeded users.
- [ ] Logging in as `manager@wind.local` redirects to dashboard.
- [ ] Sidebar shows the manager-only items (Approvals badge, Settings).
- [ ] Logging in as `officer.tlr@wind.local` redirects to dashboard with branch locked to "Thonglor" in topbar.
- [ ] Manager-only items are hidden in sidebar for the Officer.
- [ ] `/logout` clears session and redirects to `/login`.

### Non-goals

- No real data on dashboard (placeholder).
- No working pages other than login/logout/dashboard.
- No API routes for stock data yet.

---

## Phase 2 — Read paths

**Goal:** All read-only views work with seeded data. The user can browse the system but not change anything.

### Deliverables

- Dashboard with KPIs, recent movements, alerts feed (all reading live from DB).
- Stock Overview list with filters and detail drawer.
- Lot tracking page with severity filtering and FEFO-ordered default.
- Item Master list (read-only).
- Combined Movements ledger view with filters.
- Per-item movement ledger report.
- Alerts hub with low-stock and expiring tabs.
- Reorder Rules view (Manager only — read-only in this phase).

### Files (additive)

```
app/(app)/dashboard/page.tsx (real data)
app/(app)/inventory/stock/page.tsx
app/(app)/inventory/stock/[itemId]/page.tsx
app/(app)/inventory/items/page.tsx
app/(app)/inventory/items/[itemId]/page.tsx
app/(app)/inventory/lots/page.tsx
app/(app)/inventory/lots/[lotId]/page.tsx
app/(app)/movements/page.tsx
app/(app)/alerts/page.tsx
app/(app)/alerts/low-stock/page.tsx
app/(app)/alerts/expiring/page.tsx
app/(app)/reports/page.tsx
app/(app)/reports/movement-ledger/page.tsx
app/(app)/settings/reorder-rules/page.tsx

app/api/items/route.ts
app/api/items/[id]/route.ts
app/api/stock/route.ts
app/api/stock/[itemId]/route.ts
app/api/lots/route.ts
app/api/lots/[id]/route.ts
app/api/movements/route.ts
app/api/alerts/low-stock/route.ts
app/api/alerts/expiring/route.ts
app/api/branches/route.ts
app/api/categories/route.ts
app/api/reorder-rules/route.ts
app/api/reports/movement-ledger/route.ts

components/stock/data-table.tsx
components/stock/filter-bar.tsx
components/stock/page-header.tsx
components/stock/empty-state.tsx
components/stock/stat-card.tsx
components/stock/status-badge.tsx
components/stock/movement-type-badge.tsx
components/stock/cost-value.tsx
components/stock/qty-value.tsx
components/stock/date-value.tsx
components/stock/doc-link.tsx
components/stock/item-detail-drawer.tsx

lib/schemas/* (zod schemas for read endpoints)
lib/queries/* (typed Prisma query helpers)
```

### Acceptance criteria

- [ ] Dashboard KPIs match seeded numbers; cost KPI hidden for Officer.
- [ ] Stock Overview filters by category, status, branch (Manager only) — URL state survives reload.
- [ ] Lot tracking shows expired lots (red), critical (≤7d, amber), warning (≤30d), healthy.
- [ ] Officer cannot see costs anywhere; the values are absent from API responses (verify in DevTools network tab).
- [ ] Officer cannot switch branches; topbar shows their branch as static label.
- [ ] Manager can switch branches and select "All branches" for cross-branch reads.
- [ ] Per-item movement ledger renders correct running balance.
- [ ] Pagination works on all list pages.
- [ ] Empty states render when filters yield no results.

### Non-goals

- No write actions yet — buttons that would create data render disabled with tooltip "Phase 3+".

---

## Phase 3 — Receipts & Issues

**Goal:** Single-location movement primitives. Stock changes via Goods Receipt and Stock Issue.

### Deliverables

- Goods Receipt list, create form, and detail page. Receipts post immediately, no approval.
- Stock Issue list, create form, and detail page. Issues honor the ฿3,000 threshold.
- The `postMovement` primitive working with weighted average cost calculation.
- FEFO suggestion endpoint and `<LotPicker>` component.
- Approval inbox (Manager) — issues only at this phase.
- Issue Approve / Reject actions.
- Per-item average cost updates correctly.
- Re-validation on approval (stock could have changed since request).

### Files (additive)

```
app/(app)/movements/receipts/page.tsx
app/(app)/movements/receipts/new/page.tsx
app/(app)/movements/receipts/[id]/page.tsx
app/(app)/movements/issues/page.tsx
app/(app)/movements/issues/new/page.tsx
app/(app)/movements/issues/[id]/page.tsx
app/(app)/approvals/page.tsx
app/(app)/approvals/[approvalId]/page.tsx

app/api/movements/receipts/route.ts
app/api/movements/receipts/[id]/route.ts
app/api/movements/issues/route.ts
app/api/movements/issues/[id]/route.ts
app/api/movements/issues/[id]/approve/route.ts
app/api/movements/issues/[id]/reject/route.ts
app/api/lots/fefo-suggest/route.ts
app/api/approvals/route.ts

lib/stock/post-movement.ts          # core primitive
lib/stock/fefo.ts                    # FEFO algorithm
lib/stock/costing.ts                 # weighted average
lib/stock/doc-numbering.ts           # GR-YYYY-NNNN sequence
lib/stock/receipt.ts                 # createReceipt service
lib/stock/issue.ts                   # createIssue + approve services
lib/stock/thresholds.ts              # constants

components/stock/lot-picker.tsx
components/stock/approval-actions.tsx
components/stock/line-editor.tsx     # editable table for line items
components/stock/accounting-impact-preview.tsx
```

### Acceptance criteria

- [ ] Creating a Goods Receipt for a new lot creates the lot, posts a RECEIPT movement, and increments stock.
- [ ] Creating a receipt for an existing lot adds to the existing lot's qty.
- [ ] Weighted average cost recomputes correctly: `(oldQty × oldAvg + newQty × newCost) / totalQty`.
- [ ] Creating a Stock Issue under ฿3,000 by an Officer auto-posts.
- [ ] Creating a Stock Issue over ฿3,000 by an Officer enters PENDING_APPROVAL, no stock change yet.
- [ ] FEFO picker pre-selects the earliest-expiring lot.
- [ ] Officer can override FEFO with a reason; reason is stored.
- [ ] Trying to issue more than available qty returns INSUFFICIENT_STOCK error.
- [ ] Manager sees pending approvals badge with count.
- [ ] Manager can approve or reject; approval triggers movement post.
- [ ] Manager cannot approve their own request (UI hides button + server enforces).
- [ ] Re-validation: if stock decreased between request and approval, approval rejects with explanation.
- [ ] Two simultaneous issues against the same balance — one succeeds, the other fails cleanly.

### Non-goals

- No transfers, no adjustments, no count, no recall. Just receipts and issues.

---

## Phase 4 — Transfers

**Goal:** Multi-branch reality. Stock can move between branches with two-step ship/receive.

### Deliverables

- Transfer list, create form (Draft), Ship action, Receive screen, Detail page.
- IN_TRANSIT state correctly held at source (deducted) and not yet at destination.
- Discrepancy state when received qty != sent qty.
- Manager-only resolution actions for discrepancies.
- Cost basis carries from source to destination.
- Transfer entries excluded from Accounting Export (informational only).

### Files (additive)

```
app/(app)/movements/transfers/page.tsx
app/(app)/movements/transfers/new/page.tsx
app/(app)/movements/transfers/[id]/page.tsx
app/(app)/movements/transfers/[id]/receive/page.tsx

app/api/movements/transfers/route.ts
app/api/movements/transfers/[id]/route.ts
app/api/movements/transfers/[id]/ship/route.ts
app/api/movements/transfers/[id]/receive/route.ts
app/api/movements/transfers/[id]/resolve/route.ts
app/api/movements/transfers/[id]/cancel/route.ts

lib/stock/transfer.ts                # createTransfer, ship, receive, resolve

components/stock/transfer-status-timeline.tsx
components/stock/discrepancy-banner.tsx
components/stock/transfer-receive-form.tsx
```

### Acceptance criteria

- [ ] Draft transfer doesn't affect stock.
- [ ] Shipping a transfer deducts from source.
- [ ] Receiving with matching qty completes the transfer and adds to destination.
- [ ] Receiving with lower qty triggers DISCREPANCY; partial qty added to destination.
- [ ] Stock at source + stock at destination + in-transit = original total at every state.
- [ ] Manager can resolve discrepancy with "Lost in transit" → Adjustment auto-created.
- [ ] Destination's average cost recalculates correctly on receive (weighted in source's unit cost).
- [ ] Transfer doesn't appear in Accounting Export journal table.

### Non-goals

- No multi-branch consolidation reports.
- No partial-ship (split a transfer mid-flight).

---

## Phase 5 — Counts

**Goal:** Cycle counts with variance approval feeding Adjustments.

### Deliverables

- Count session list, create page, count screen, review page.
- Snapshot of stock on session start.
- Per-line save with auto-variance compute.
- Blind count toggle hides system qty during counting.
- Recount workflow (variance over threshold flags `needsRecount`).
- Manager review: approve / recount / reject per line.
- Approval generates one Adjustment with COUNT_VARIANCE reason.

### Files (additive)

```
app/(app)/counts/page.tsx
app/(app)/counts/new/page.tsx
app/(app)/counts/[id]/page.tsx
app/(app)/counts/[id]/count/page.tsx
app/(app)/counts/[id]/review/page.tsx

app/api/counts/route.ts
app/api/counts/[id]/route.ts
app/api/counts/[id]/lines/[lineId]/route.ts
app/api/counts/[id]/submit/route.ts
app/api/counts/[id]/approve/route.ts
app/api/counts/[id]/cancel/route.ts

app/(app)/movements/adjustments/page.tsx
app/(app)/movements/adjustments/new/page.tsx
app/(app)/movements/adjustments/[id]/page.tsx
app/api/movements/adjustments/route.ts
app/api/movements/adjustments/[id]/route.ts
app/api/movements/adjustments/[id]/approve/route.ts
app/api/movements/adjustments/[id]/reject/route.ts

lib/stock/count.ts
lib/stock/adjustment.ts

components/stock/count-progress.tsx
components/stock/variance-row.tsx
```

### Acceptance criteria

- [ ] New count session snapshots `StockOnHand` correctly.
- [ ] Blind toggle hides systemQty in counter UI.
- [ ] Counted qty triggers needsRecount when variance >5% or >฿1,000.
- [ ] Manager review shows all variances grouped by recount-needed.
- [ ] Approving a session creates Adjustment + AdjustmentLines + posts movements.
- [ ] Rejected lines don't create movements.
- [ ] Standalone Adjustment (not from count) works through same approval flow.
- [ ] Adjustment requires note (min 20 chars) before submission.

### Non-goals

- No batch counting via barcode scanner.
- No multi-counter parallel sessions.

---

## Phase 6 — Alerts & Recall

**Goal:** Operational alerts and lot trace + recall workflow.

### Deliverables

- PO Suggestions page with supplier-grouped output and CSV export.
- Recall list, create form (Manager), detail page with trace.
- Lot trace tool — search any lot, see upstream/current/downstream.
- Auto-quarantine of recalled lots (status RECALLED, FEFO excludes them).
- Recall resolution flow.

### Files (additive)

```
app/(app)/alerts/po-suggestions/page.tsx
app/(app)/recall/page.tsx
app/(app)/recall/new/page.tsx
app/(app)/recall/[id]/page.tsx
app/(app)/recall/trace/page.tsx

app/api/alerts/po-suggestions/route.ts
app/api/alerts/po-suggestions/export.csv/route.ts
app/api/recall/route.ts
app/api/recall/[id]/route.ts
app/api/recall/[id]/resolve/route.ts
app/api/recall/trace/route.ts

lib/stock/recall.ts
lib/stock/replenishment.ts
lib/csv.ts
```

### Acceptance criteria

- [ ] PO Suggestions correctly groups items by their last supplier.
- [ ] PO Suggestion CSV downloads and matches the on-screen list.
- [ ] Initiating a recall on a lot sets `Lot.status = RECALLED` and creates RecallTrace per branch.
- [ ] Recalled lots disappear from FEFO suggestions on subsequent issues.
- [ ] Lot trace returns upstream (supplier, receipt), current (per-branch qty), and downstream (issued summary).
- [ ] Resolving a recall sets status RESOLVED and records the resolver + note.

### Non-goals

- No real PO module — CSV is the integration point.
- No patient-level downstream trace.

---

## Phase 7 — Accounting Export

**Goal:** The bridge to accounting. No GL writes, just a structured export.

### Deliverables

- `/reports/accounting-export` page with month picker, summary cards, journal entries table, reconciliation, and informational transfer section.
- CSV download endpoint, UTF-8 with BOM, balanced.
- Slow-moving and shrinkage reports (Manager only).
- Stock valuation report.

### Files (additive)

```
app/(app)/reports/valuation/page.tsx
app/(app)/reports/slow-moving/page.tsx
app/(app)/reports/shrinkage/page.tsx
app/(app)/reports/accounting-export/page.tsx

app/api/reports/valuation/route.ts
app/api/reports/slow-moving/route.ts
app/api/reports/shrinkage/route.ts
app/api/reports/accounting-export/route.ts
app/api/reports/accounting-export/download.csv/route.ts

lib/accounting/account-map.ts
lib/accounting/journal.ts            # buildJournalEntries
lib/accounting/csv.ts
lib/reports/valuation.ts
lib/reports/slow-moving.ts
lib/reports/shrinkage.ts
```

### Acceptance criteria

- [ ] Accounting export for May 2026 returns balanced journal (sum debits = sum credits).
- [ ] Receipts produce 3-line entries when VAT is involved (Inventory + VAT + AP).
- [ ] Issues produce 2-line entries (COGS + Inventory).
- [ ] Adjustments map correctly per reason.
- [ ] Transfers do NOT appear in journal entries table; they appear in informational section.
- [ ] CSV file imports cleanly into Excel with Thai characters intact (BOM).
- [ ] Reconciliation: opening + receipts - COGS ± adjustments = closing matches live computed value.
- [ ] Officer trying to access this page → 403.

### Non-goals

- No two-way sync with PEAK Account or any accounting system.
- No multi-currency.

---

## Phase 8 — Polish

**Goal:** The prototype feels production-grade. Empty states, loading states, error states, deploy.

### Deliverables

- Loading skeletons on every list and detail page.
- Empty states with helpful primary actions.
- Error boundaries on every route group.
- Toast notifications for all mutations (success, warning, error).
- Form validation messaging consistent and friendly.
- Mobile/tablet responsive review (sidebar collapses to drawer, tables horizontal scroll).
- Vercel deployment with production DB.
- Smoke test pass with all 8 phases' features.
- README with run/deploy instructions.

### Files

```
app/global-error.tsx
app/error.tsx
app/(app)/error.tsx
app/(app)/loading.tsx
components/stock/skeleton-table.tsx

README.md
docs/RUNBOOK.md          # daily ops, common issues
```

### Acceptance criteria

- [ ] No raw "Internal Server Error" anywhere — every error path renders a useful message.
- [ ] No `any`, no `// @ts-ignore`, no `console.log` in committed code.
- [ ] Lint and typecheck pass.
- [ ] Vercel preview deploys on PR; production deploys on merge to main.
- [ ] DB migration ran cleanly on production.
- [ ] All 5 priority features (FEFO, Multi-branch transfer, Stock count, Reorder alerts, Recall) demonstrable end-to-end on the live URL.
- [ ] README explains: how to run locally, how to deploy, how to seed.

---

## Cross-cutting concerns (apply throughout)

- **Use the `postMovement` primitive** for ALL stock changes. Don't bypass.
- **Wrap multi-line writes in transactions** (`prisma.$transaction(..., { isolationLevel: 'Serializable' })`).
- **Strip cost fields from API responses** when user lacks `viewCost`.
- **Branch-scope every read** via `branchScope(session, requestedBranchId)`.
- **Document numbers** are sequential per type per year — atomic generation.
- **Validate at the boundary** — every API request body and response goes through zod.
