# 06 — Pages & Flows

## Purpose

For each page in the site map, this file defines:
1. **What it does** (purpose, primary user task)
2. **Wireframe** (HTML reference — see `wireframes/` directory)
3. **Data shape** (what's queried, what's shown)
4. **Interactions** (what's clickable, what changes state)
5. **Permissions** (role-specific differences)

For each interactive element, behavior is defined here. For the underlying API, see `07-api-contracts.md`.

## Wireframe Reference

HTML mockups for each page live in `/wireframes/`. They're standalone HTML files using the same design tokens as the production app. Use them as visual reference when building components — match the layout, density, and visual weight.

| Page | Wireframe |
|---|---|
| App shell (sidebar + topbar) | `wireframes/00-shell.html` |
| Dashboard | `wireframes/01-dashboard.html` |
| Stock Overview | `wireframes/02-stock-overview.html` |
| Lot Tracking | `wireframes/03-lot-tracking.html` |
| Goods Receipt — create | `wireframes/04-receipt-create.html` |
| Stock Issue — create | `wireframes/05-issue-create.html` |
| Transfer — create / ship / receive | `wireframes/06-transfer.html` |
| Stock Count — count screen | `wireframes/07-count.html` |
| Alerts | `wireframes/08-alerts.html` |
| Recall — lot trace | `wireframes/09-recall-trace.html` |
| Accounting Export | `wireframes/10-accounting-export.html` |

## Page Specifications

### /login

**Purpose:** Mock auth — pick a seeded user.

**Layout:** Centered card, no shell.

**Fields:**
- User select (loaded from seed) — shows name, role, branch.
- "Sign in" button.

**On submit:** POST to `/api/auth/login` with `{ userId }`. Server sets `wind_stock_session` cookie. Redirect to `/dashboard`.

---

### /dashboard

**Purpose:** Daily landing page. Show what needs attention today.

**Sections:**

1. **Header strip** — page title, "Today is 2026-05-06". Quick actions: "+ Receive goods", "+ Transfer", "+ Start count".

2. **KPI row (4 stats):**
   - **Stock value** — sum of `qtyOnHand × averageCost` for current branch (or all if Manager + "all branches"). **Hidden for Stock Officer.**
   - **Total SKUs** — count of distinct items with stock > 0.
   - **Low stock** — count where `qtyAvailable < ROP`. Click → `/alerts/low-stock`.
   - **Expiring** — count of lots with `daysToExpiry <= 30`. Click → `/alerts/expiring`.

3. **Two-column body:**
   - **Left (60%): Recent movements** — last 10 movements for the current branch scope. Columns: time, type badge, item, qty (signed), by user. Click row → opens that movement's detail.
   - **Right (40%): Alerts feed** — top 5 alerts (mixed sources). Each alert is a small left-bordered block with severity color and link.

**Permissions:**
- Stock Officer: stock value KPI shows `—`. Quick action "+ Transfer" creates from their own branch only. Recent movements scoped to own branch.
- Branch Manager: full view.

---

### /inventory/stock — Stock Overview

**Purpose:** Master list of every item with current stock state. Most-used page.

**Filter bar:** search (SKU/name), category, status (OK/Low/Out/Expiring), branch (Manager only), checkbox "Lot-tracked only".

**Table columns:**
- SKU (mono, click → drawer)
- Name (with brand subtext)
- Category
- On hand (qty + uom)
- Reserved
- Available (= on hand - reserved, bold)
- ROP (from reorder rule, muted)
- Status badge (OK/LOW/OUT/EXPIRING/EXPIRED)
- Next expiry date (with severity color)

**Status logic:**
```
qtyAvailable == 0           → OUT
qtyAvailable < ROP          → LOW
hasExpiringLot(<=7days)     → EXPIRING (overrides LOW)
hasExpiredLot               → EXPIRED (overrides EXPIRING)
otherwise                   → OK
```

**Row click:** opens right-side `<Sheet>` drawer with item summary, lot list per branch (Manager: all; Officer: own only), recent movements, and "Open full view" button.

**Footer:** pagination, page size selector (25/50/100), CSV export button.

**Empty state:** "No items match these filters."

---

### /inventory/stock/[itemId] — Item drawer / detail

The drawer route can also be navigated as a full page when shared via URL.

**Sections:**
1. **Header** — name, SKU, category, brand, image (if any), tracking flags as badges.
2. **Stock summary tabs:** "By branch" (table: branch, on hand, reserved, available, avg cost) and "By lot" (table: lot, branch, qty, expiry, days left).
3. **Reorder rules** (Manager only) — collapsed card showing current min/max/ROP per branch with edit link.
4. **Recent movements** — last 20 movements for this item across branches (or own only for SO).

---

### /inventory/lots — Lot & Expiry tracking ⭐

**Purpose:** Operational hub for managing lots — find what's expiring, what to use first, what to write off.

**Stat row:** Expired count (red), ≤7d count (red), ≤30d count (amber), Healthy count (green).

**Filter bar:** search (lot or item), severity, sort (default: earliest expiry first — FEFO).

**Table columns:**
- Lot number (mono)
- Item name
- Qty
- Mfg date
- Exp date
- Days left (signed; "EXPIRED" pill if negative)
- Location (branch / zone)
- Action button (Write-off / Transfer / Use / Details depending on severity)

**Row coloring:**
- Expired: red tint background
- ≤7d: amber tint
- Otherwise: default

**Action button behavior:**
- Expired → opens "Create Adjustment (write-off)" prefilled with this lot's qty.
- ≤30d → opens dropdown: "Transfer to another branch" / "Issue (use)" / "Write-off".
- Healthy → "Details" → opens lot detail.

**Bottom info bar:** Educational note about FEFO behavior — "Stock issues and transfers auto-pick the earliest-expiring lot. Override with reason."

---

### /movements/receipts/new — Goods Receipt create ⭐

**Purpose:** Record stock arriving from a supplier.

**Layout:** 2-column (form 2/3, accounting impact panel 1/3).

**Header fields (left card):**
- PO Number (text, optional)
- Supplier (Select, required)
- Receive date (DatePicker, default today)
- Destination branch + zone (Select, required) — defaults to user's branch
- Invoice number (text, optional)
- Invoice amount (number, optional — auto-calculated if empty)
- VAT included? (Switch, default true)

**Lines editor:**
Editable table with columns:
- Item (Combobox — search SKU/name)
- Lot No (text, required for lot-tracked)
- Mfg date (DatePicker)
- Exp date (DatePicker, required for lot-tracked)
- Qty (number, right-aligned)
- Unit cost (number)
- Line total (computed)
- Remove (×)

"+ Add line" button at bottom.

**Footer summary:** N items · M units · Total ฿XXX.XX

**Form actions:** Cancel · Save as draft · Confirm receipt (primary)

**Right panel — Accounting impact:**

```
This receipt will create:

Dr. Inventory             ฿XXX.XX
   Cr. Accounts Payable      ฿XXX.XX

  with VAT 7%:
Dr. Inventory             ฿XXX.XX
Dr. VAT Receivable        ฿XX.XX
   Cr. Accounts Payable     ฿XXX.XX

This will appear in the Accounting Export
under "Receipts · 2026-05".
```

**Validation:**
- At least one line.
- Each lot-tracked line must have lot number and expiry date.
- Expiry must be future-dated unless override flag set (with manager note).
- Lot uniqueness: warn if `(item, lotNumber)` already exists with different expiry.

**On submit:**
- Server creates `GoodsReceipt` + `GoodsReceiptLine[]`, upserts `Lot[]`, posts `RECEIPT` movements, recomputes weighted average per (item, branch).
- Toast: `Receipt GR-2026-0123 posted`.
- Redirect to `/movements/receipts/[id]`.

---

### /movements/issues/new — Stock Issue create ⭐

**Purpose:** Record stock leaving inventory for use, damage, write-off, etc.

**Layout:** 2-column.

**Header fields:**
- Branch (Select; SO locked to own).
- Reason (Select — `IssueReason` enum).
- Reference (text — case number, free form).
- Occurred at (DatePicker, default now).
- Notes (Textarea).

**Lines editor:**
Per row:
- Item (Combobox)
- Lot (auto-suggested via FEFO; LotPicker shows current top suggestion + "Change" link)
- Qty (number)
- Unit cost (read-only — shows averageCost; **hidden** from Stock Officer)
- Line total (read-only; **hidden** from Stock Officer)

**LotPicker behavior:**
- Default: shows the FEFO-suggested lot inline ("Lot BT25092 · Exp 2026-05-13 · 7d").
- "Change" → popover with lot list ordered by FEFO. Pick a different lot → ask for override reason (text, min 10 chars).
- If chosen lot can't fully cover qty, allow split across multiple lots (each line splits into multiple in DB).

**Right panel — Approval preview:**

```
[ Stock Officer view ]
This issue will be submitted for Manager approval
because it requires review.
- Notify Manager: Yes
- Effective date: on approval

[ Stock Officer view, under threshold ]
This issue will post immediately.

[ Manager view ]
You may post this directly or save for review.

[ Cost-visible: shows total in the right panel ]
Total value: ฿X,XXX.XX
Threshold for approval: ฿3,000.00
```

**Form actions:**
- If under threshold and SO: "Confirm issue" posts immediately.
- If over threshold or Manager: "Submit for approval" / "Post (Manager only)".

**On submit (auto-post):**
- Server creates `StockIssue`, posts movements, redirects to detail.

**On submit (pending):**
- Server creates `StockIssue` with `status = PENDING_APPROVAL`, creates `Approval` record, redirects to detail with banner "Awaiting approval".

---

### /movements/transfers/new — Transfer create

**Purpose:** Move stock from one branch to another.

**Header:**
- Source branch (default: user's branch; Manager can change).
- Destination branch (Select).
- Notes.

**Lines editor:** Same as issue but qty is `qtySent`.

**Form actions:** Save as draft · Ship now (primary)

**"Ship now" effect:** Status `DRAFT → IN_TRANSIT`, posts `TRANSFER_OUT` movements at source. Redirect to transfer detail.

---

### /movements/transfers/[id] — Transfer detail

Shows transfer card with status timeline (DRAFT · IN_TRANSIT · COMPLETED/DISCREPANCY).

**Status-specific UI:**

- **DRAFT** at source: Edit button, Ship button.
- **IN_TRANSIT**: read-only at source. At destination, big primary "Receive shipment" button.
- **DISCREPANCY**: red banner explaining; for Manager, "Resolve" actions: "Mark as lost in transit" / "Recount" / "Edit received qty".
- **COMPLETED**: read-only with movement history.

---

### /movements/transfers/[id]/receive — Receive screen

**Purpose:** Mobile-friendly screen for receiving a shipment.

**Layout:** Single column, large touch targets.

For each line:
- Item name (large)
- Lot, expiry (subtext)
- Qty sent (large number, gray)
- Qty received (large input field, default = qtySent)
- "Discrepancy?" toggle (auto-on if mismatch)
- Discrepancy note (textarea, required if toggle on)

Bottom:
- Summary: "X of Y lines confirmed"
- Big primary button: "Confirm receipt"

**On confirm:**
- If all qtyReceived == qtySent → status COMPLETED, post `TRANSFER_IN` movements.
- Else → status DISCREPANCY, post `TRANSFER_IN` for actual qty, leave discrepancies for Manager.

---

### /movements/adjustments/new — Adjustment create

**Header:**
- Branch (SO locked).
- Reason (Select — `AdjustmentReason`).
- Linked count session (read-only if originated from a count, else hidden).
- Notes (required, min 20 chars).

**Lines:**
- Item, lot (if applicable), qty delta (signed), unit cost (read-only avg, hidden for SO).

**Right panel — Approval notice:**
```
All adjustments require Manager approval.
You'll receive a notification when reviewed.
```

**Submit:** always creates `PENDING_APPROVAL`. Cannot self-approve.

---

### /counts/new — Count session setup

**Form (single column):**
- Type (Radio: Full / Cycle / Spot)
- Branch (SO locked)
- Zone filter (Select, optional)
- Category filter (Select, optional)
- Blind count (Switch, default ON)
- Scheduled at (DatePicker, optional)
- Notes

**On submit:** creates session, snapshots `StockOnHand` into `CountLine[]`, redirects to `/counts/[id]/count`.

---

### /counts/[id]/count — Counting screen

**Purpose:** Where users key in counted quantities.

**Layout:** Stays compact. Top: progress bar + session info. Body: table of items.

**Table columns:**
- Item (with lot if lot-tracked)
- System qty (**hidden if blind**)
- Counted qty (number input, focus auto-advances on Enter)
- Variance (computed; **hidden if blind**)
- Save indicator (✓ when saved)

**Save:** auto-save per row on blur or Enter. Or "Save all" button bottom.

**Bottom actions:** Cancel session · Submit for approval (when all lines counted).

---

### /counts/[id]/review — Variance approval (Manager)

**Purpose:** Manager reviews variances before they become adjustments.

**Top stats:** total lines, counted, variance count, variance value (positive/negative split).

**Variance table:**
- Item / lot
- System qty
- Counted qty
- Variance qty (signed, colored)
- Variance value (signed, colored)
- Recount? (badge if `needsRecount`)
- Action: Approve / Recount / Reject (per line, or bulk)

**Bottom:** Decision note (textarea, optional). Action: "Approve session" (creates Adjustment from approved variances).

---

### /alerts — Alerts hub

**Tabs:** All · Low stock · Expiring · PO Suggestions · Recalls

**Each tab:** small-table list with primary action per row (e.g., "Create Transfer", "Generate PO").

---

### /alerts/po-suggestions

**Table:**
- Item
- Branch
- Current available
- ROP / Min
- Suggested qty
- Suggested supplier (last supplier for this item)
- Estimated cost (Manager only)
- Last lead time

**Actions:** Select rows · "Export selected as CSV" · "Mark as ordered" (sets a flag so it's excluded from next regeneration).

The CSV is the prototype's stand-in for a real PO module — purchasing reads it.

---

### /recall/trace — Lot Trace tool ⭐

**Purpose:** Find where a lot is, where it came from, and where it went.

**Header:**
- Lot number input (auto-complete).
- "Trace" button.

**Result (after trace):**

Three sections side by side or stacked:

1. **Upstream** — supplier, received date, doc number, unit cost (Manager only).
2. **Current state** — lot status, total qty across all branches, table by branch (qty, status).
3. **Downstream** — issued movements summary: count by reason, by date range. **Mocked** as aggregate (no link to specific patient/treatment in prototype).

**Action button:** "Initiate recall on this lot" (Manager only) → opens `/recall/new?lotId=...`.

---

### /recall/new — Initiate recall (Manager)

**Form:**
- Affected item (Select, required).
- Affected lot numbers (text, comma-separated).
- Reason (textarea, required).
- Source (radio: supplier / internal / regulator).

**On submit:**
- Server creates `Recall`, runs auto-trace, creates `RecallTrace[]`, sets `Lot.status = RECALLED` for each affected lot.
- Toast: "Recall RCL-2026-0001 active. 3 branches affected."
- Redirect to `/recall/[id]`.

---

### /recall/[id] — Recall detail

**Header:** doc number, status, dates, reason.

**Trace table:** branch, qty held (still in inventory), qty consumed (already issued), qty disposed (written off so far). Actions per branch: "Quarantine remaining" (creates adjustment to QUARANTINE zone — simplified in prototype as just a write-off with `notes = 'recall hold'`).

**Resolution actions** (Manager): "Mark resolved" requires note.

---

### /reports/movement-ledger

**Purpose:** Per-item account history. Like a bank statement.

**Header:**
- Item (Select, required — page is empty until selected).
- Branch (Select; default current).
- Date range (DatePicker pair).

**Body:**
- Summary stats: opening balance, total in, total out, closing balance, ending value.
- Ledger table:
  - Date / time
  - Movement type
  - Doc number
  - Lot
  - Qty (signed)
  - Running balance
  - Unit cost (Manager only)
  - Total cost (Manager only)
  - By user
  - Notes

---

### /reports/valuation [BM only]

**Purpose:** Inventory value snapshot for the balance sheet.

**Header:** as-of date (default today), branch filter.

**Body:**
- Big number: total value across all selected branches.
- Breakdown by category (table + horizontal bar chart).
- Breakdown by branch (table).
- Top 20 items by value (table).

**Export:** CSV.

---

### /reports/accounting-export ⭐ [BM only]

**Purpose:** Standalone view of "what to send to accounting". This is the bridge to the (out-of-scope) accounting module.

**Header:**
- Period (Month picker, default current month).
- Branch filter.
- Export button (CSV download, generates per-day journal entries).

**Body — three sections:**

1. **Summary cards:**
   - Total receipts value
   - Total COGS (issues + adjustments out)
   - Total adjustments in (positive)
   - Net change in inventory value
   - Total transfers (informational, no GL impact)

2. **Journal entries preview** (table):
   - Date
   - Doc reference
   - Type
   - Dr account / Cr account / Amount

3. **Inventory snapshot** at period start vs period end with delta:
   ```
   Opening inventory value     ฿2,430,500.00
   + Receipts                   +฿180,000.00
   - COGS                       -฿120,500.00
   ± Adjustments                  -฿4,200.00
   ──────────────────────
   Closing inventory value     ฿2,485,800.00
   ```

**See `09-accounting-export.md` for full mapping logic.**

---

### /approvals [BM only]

**Purpose:** Single inbox for all pending approvals.

**Tabs:** All · Issues · Adjustments · Counts

**Table columns:**
- Doc number
- Type badge
- Branch
- Requested by (with avatar)
- Requested at
- Value (Manager — always visible)
- Reason
- Action (Approve / Reject inline, or "Open" for full view)

Inline approve opens a confirm dialog with optional decision note. Inline reject requires a decision note.

---

### /settings/reorder-rules [BM only]

**Purpose:** Set min/max/ROP per item per branch.

**Layout:**
- Filter: branch, category, search.
- Table: item, branch, strategy, min, max, ROP, safety stock, lead time, active toggle, edit.
- Edit opens inline row editor.

---

## Wireframes — HTML Files

The actual HTML wireframes are saved in the `wireframes/` directory. They are reference-only — match their layout when implementing the React version. They use simplified inline styles approximating the design tokens defined in `05-ui-design-system.md`.

See files:
- `wireframes/00-shell.html`
- `wireframes/01-dashboard.html`
- `wireframes/02-stock-overview.html`
- `wireframes/03-lot-tracking.html`
- `wireframes/04-receipt-create.html`
- `wireframes/05-issue-create.html`
- `wireframes/06-transfer.html`
- `wireframes/07-count.html`
- `wireframes/08-alerts.html`
- `wireframes/09-recall-trace.html`
- `wireframes/10-accounting-export.html`
