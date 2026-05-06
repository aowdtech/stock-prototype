# 04 — Site Map

## Purpose

Defines every route in the application, the sidebar grouping, role visibility, and the deep-link patterns. This is the navigation contract.

## Route Tree

```
/login                                 (mock login)
/logout                                (POST — clears cookie, redirects to /login)

/                                      (redirects to /dashboard)

/dashboard                             [SO, BM]   Home — KPIs, recent movements, alerts feed

/inventory
  /inventory/stock                     [SO, BM]   Stock Overview — main table
  /inventory/stock/[itemId]            [SO, BM]   Item detail drawer (expanded view)
  /inventory/items                     [SO, BM]   Item Master (BM has CRUD; SO read-only)
  /inventory/items/new                 [BM only]
  /inventory/items/[itemId]            [SO, BM]   Item edit (BM only writes)
  /inventory/lots                      [SO, BM]   Lot & Expiry tracking
  /inventory/lots/[lotId]              [SO, BM]   Lot detail
  /inventory/aging                     [BM only]  Stock Aging report-as-page

/movements
  /movements                           [SO, BM]   Combined movement ledger (filterable)
  /movements/receipts                  [SO, BM]   List of goods receipts
  /movements/receipts/new              [SO, BM]   Create receipt
  /movements/receipts/[id]             [SO, BM]   View receipt detail
  /movements/issues                    [SO, BM]   List of stock issues
  /movements/issues/new                [SO, BM]   Create issue
  /movements/issues/[id]               [SO, BM]   View issue detail (Approve action shown if pending)
  /movements/transfers                 [SO, BM]   Transfer list
  /movements/transfers/new             [SO, BM]   Create transfer
  /movements/transfers/[id]            [SO, BM]   Transfer detail (Ship/Receive actions inline)
  /movements/transfers/[id]/receive    [SO, BM]   Receive screen (mobile-friendly)
  /movements/adjustments               [SO, BM]   Adjustment list
  /movements/adjustments/new           [SO, BM]   Create adjustment (always pending)
  /movements/adjustments/[id]          [SO, BM]   Adjustment detail

/counts
  /counts                              [SO, BM]   Count session list
  /counts/new                          [SO, BM]   Create new session (setup)
  /counts/[id]                         [SO, BM]   Session overview
  /counts/[id]/count                   [SO, BM]   Counting screen (data entry)
  /counts/[id]/review                  [BM only]  Variance review & approve

/alerts
  /alerts                              [SO, BM]   Combined alerts feed
  /alerts/low-stock                    [SO, BM]   Below-ROP items
  /alerts/expiring                     [SO, BM]   Expiring soon
  /alerts/po-suggestions               [SO, BM]   Auto-generated PO suggestions

/recall
  /recall                              [SO, BM]   Active recalls list
  /recall/new                          [BM only]  Initiate recall
  /recall/[id]                         [SO, BM]   Recall detail with traces
  /recall/trace                        [SO, BM]   Lot trace tool (search by lot number)

/reports
  /reports                             [SO, BM]   Reports landing (cards)
  /reports/movement-ledger             [SO, BM]   Per-item ledger (qty-only for SO)
  /reports/valuation                   [BM only]  Stock valuation
  /reports/slow-moving                 [BM only]  Slow moving / dead stock
  /reports/shrinkage                   [BM only]  Shrinkage analysis
  /reports/accounting-export           [BM only]  Accounting journal export

/approvals                             [BM only]  Pending approval queue (issues, adjustments, counts)
  /approvals/[approvalId]              [BM only]  Approval detail with approve/reject form

/settings
  /settings                            [BM only]  Settings landing
  /settings/branches                   [BM only]  Branches & zones
  /settings/categories                 [BM only]  Item categories
  /settings/suppliers                  [SO, BM]   Suppliers
  /settings/reorder-rules              [BM only]  Min/max/ROP per item per branch
  /settings/users                      [BM only]  Hardcoded user list (read-only in prototype)
```

## Route Group Structure

Use Next.js App Router route groups:

```
app/
  (auth)/
    login/page.tsx
  (app)/                       (protected — checks session)
    layout.tsx                 (shell with sidebar + topbar)
    dashboard/page.tsx
    inventory/...
    movements/...
    counts/...
    alerts/...
    recall/...
    reports/...
    approvals/...
    settings/...
  api/
    ...
```

The `(app)/layout.tsx` is the only layout that renders the shell. Login page has a minimal centered layout.

## Sidebar

The sidebar is rendered in `(app)/layout.tsx`. It reads the session and shows/hides items by role.

### Sidebar groups

```
Brand: WIND Stock                        [v0.1]
─────────────────────────────────────
Section: MAIN
  📊 Dashboard
  📦 Inventory
       └ Stock
       └ Items
       └ Lots
       └ Aging                           [BM only]

Section: MOVEMENTS
  ↻ Movements (ledger)
  ↓ Goods Receipt
  ↑ Stock Issue
  ⇄ Transfers                            [badge: in-transit count]
  ± Adjustments

Section: OPERATIONS
  🔢 Stock Count
  ⚠ Alerts                               [badge: total alerts]
  ☠ Recall                               [badge if active]
  📑 Reports

Section: MANAGER                         [BM only]
  ✓ Approvals                            [badge: pending count]
  ⚙ Settings
─────────────────────────────────────
Logged in: <name> (Role)
Branch: <name>                           [SO: static] [BM: select]
[Logout]
```

### Active state

Highlight by route prefix match:
- `/inventory/*` → "Inventory" group expanded, current sub-item highlighted
- Use shadcn's `data-state="active"` pattern

### Behavior

- Sidebar is sticky-left, 220px wide, full height.
- Collapsible to icon-only (40px) via top toggle, persisted in localStorage `wind:sidebar:collapsed`.
- Sub-items expand under their parent group.
- On mobile (<768px), sidebar slides over content via Sheet drawer.

## Topbar

```
[≡]  [Branch ▾]  [Search ────────────]   |   [Date · Time]  [Bell 3]  [User ▾]
```

- `[≡]` — sidebar collapse toggle.
- **Branch switcher** — Stock Officer: text label only ("Thonglor"). Branch Manager: select with all branches + "All branches" for cross-branch reads.
- **Search** — global search across SKU, item name, lot number, document number. Submits to `/search?q=...` (out of scope to build the search results page; for the prototype, search inline-filters the current page if it has a table, otherwise it's a no-op with toast "Search coming soon").
- **Date / time** — Asia/Bangkok, updates every minute.
- **Bell** — alert icon with count. Click → opens dropdown listing top 5 alerts, "View all" link to `/alerts`.
- **User menu** — dropdown: name, role, branch, "Logout".

## Breadcrumbs

Every page (except dashboard) renders a small breadcrumb above the page title:

```
Inventory  /  Stock Overview
```

Last segment matches `<h1>` (page title).

## Empty States, 404, 403

- **404** — `/app/not-found.tsx` — friendly empty state with link back to dashboard.
- **403** — when a Stock Officer hits a Manager-only route, the route's `page.tsx` checks role and renders a `<RoleGate>` component that says "This page is restricted to Branch Managers." with a back-to-dashboard link. No redirect (clearer to the user).
- **Empty list states** — every list page (no data) renders an inline empty state with a primary action.

## Deep Linking — URL State

Most list pages use URL search params for filters so links are shareable and back/forward works:

| Page | Query params |
|---|---|
| `/inventory/stock` | `q`, `category`, `status` (ok/low/out/expiring), `branch` (BM only), `lotTrackedOnly` |
| `/inventory/lots` | `q`, `severity` (expired/critical/warning/healthy), `sort` |
| `/movements/*` (lists) | `from`, `to` (date range), `type`, `status`, `q` |
| `/movements/transfers` | `direction` (out/in), `status`, `branch` |
| `/counts` | `status`, `from`, `to` |
| `/alerts` | `kind` (low-stock/expiring/po) |
| `/reports/movement-ledger` | `itemId` (required), `from`, `to`, `branch` |

Use `nuqs` or hand-rolled `useSearchParams` + URL update — pick one and stay consistent. Recommendation: hand-rolled helpers under `lib/url-state.ts`.

## Page Title (browser tab)

`{pageName} · WIND Stock`

E.g., `Stock Overview · WIND Stock`.

## Sidebar Visibility by Role — Definitive

| Sidebar item | Stock Officer | Branch Manager |
|---|:---:|:---:|
| Dashboard | ✅ | ✅ |
| Inventory > Stock | ✅ | ✅ |
| Inventory > Items | ✅ | ✅ |
| Inventory > Lots | ✅ | ✅ |
| Inventory > Aging | ❌ | ✅ |
| Movements (all) | ✅ | ✅ |
| Stock Count | ✅ | ✅ |
| Alerts | ✅ | ✅ |
| Recall | ✅ | ✅ |
| Reports landing | ✅ | ✅ |
| Reports > Valuation, Slow-moving, Shrinkage, Accounting | ❌ | ✅ |
| Approvals | ❌ | ✅ |
| Settings (all) | ❌ (or 👁 for suppliers only) | ✅ |

Stock Officer only sees Suppliers under Settings. To keep the sidebar clean, render Settings as a top-level item but the sub-list per role differs.

## Navigation Patterns

- **Create flows** are full pages, not modals. Modals only for confirmations.
- **Detail screens** are full pages. Side drawers used only for "quick view from a list" — clicking a row opens a drawer with summary; "Open full view" link goes to the full page.
- **Sub-actions inside a detail page** (e.g., approve, ship transfer) are inline buttons that open small confirm dialogs.
