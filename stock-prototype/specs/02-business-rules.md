# 02 — Business Rules

## Purpose

This file defines all behavior that mutates stock state. If a rule is here and the implementation differs, the implementation is wrong.

Read alongside `01-domain-model.md` (data shape) and `07-api-contracts.md` (request/response).

## Core Invariants

These must hold at all times. Any code path that could violate them must be rejected.

1. **Conservation of stock.** For every successful transfer, total system stock is unchanged. `qtyDelta` on the OUT movement equals `-qtyDelta` on the IN movement.
2. **Stock cannot go negative.** `StockOnHand.qtyOnHand >= 0` at all times. A movement that would violate this is rejected with `BusinessRuleError("INSUFFICIENT_STOCK")`.
3. **Reserved cannot exceed on-hand.** `qtyReserved <= qtyOnHand`.
4. **Lot consistency.** A movement against a lot-tracked item without `lotId` is rejected. A movement against an `EXPIRED` or `RECALLED` lot is rejected unless the movement type is `ADJUSTMENT_OUT` (write-off).
5. **Posted is final.** A `POSTED` movement cannot be deleted or modified. It can only be neutralized by a reversing movement (counter-entry with `reversalOfId`).
6. **Approval before effect.** Movements requiring approval are not posted until approval is granted. They live in `DRAFT` or `PENDING_APPROVAL` state with no effect on `StockOnHand`.

## Movement Posting — The Core Algorithm

This is the canonical write path. All higher-level operations (receipt, issue, transfer, adjustment) decompose into one or more calls to this primitive.

```ts
// lib/stock/post-movement.ts
async function postMovement(tx: Prisma.TransactionClient, input: {
  type: MovementType;
  itemId: string;
  branchId: string;
  lotId?: string;
  qtyDelta: Decimal;     // signed
  unitCost: Decimal;
  occurredAt?: Date;
  source: { goodsReceiptId?, stockIssueId?, transferId?, adjustmentId? };
  createdById: string;
  notes?: string;
}): Promise<StockMovement>
```

### Steps

1. **Lock or read-with-version** the affected `StockOnHand` row:
   - For `ISSUE`, `TRANSFER_OUT`, `ADJUSTMENT_OUT`: use `SELECT ... FOR UPDATE` pessimistic lock. These are decrements; race conditions cause oversells.
   - For `RECEIPT`, `TRANSFER_IN`, `ADJUSTMENT_IN`: optimistic update via `version` is sufficient.

2. **Validate**:
   - Item exists and `isActive`.
   - Branch exists and `isActive`.
   - If item is lot-tracked, `lotId` is provided and lot is not `EXPIRED`/`RECALLED` (except write-offs).
   - For decrements: `qtyOnHand + qtyDelta >= 0`. (`qtyDelta` is negative.)

3. **Recompute average cost** (only on RECEIPT and TRANSFER_IN — see "Costing" below):
   ```
   newQty = oldQty + qtyDelta
   if newQty > 0 and qtyDelta > 0:
     newAvgCost = ((oldQty * oldAvgCost) + (qtyDelta * unitCost)) / newQty
   else:
     newAvgCost = oldAvgCost   // decrements don't change avg cost
   ```

4. **Upsert StockOnHand** with `version + 1`. If the row didn't exist (first receipt of this item/lot/branch combination), insert it.

5. **Insert StockMovement** with `qtyDelta`, `unitCost`, computed `totalCost = qtyDelta * unitCost`.

6. **Update `Item.lastCost`** on receipts only (most recent unitCost wins).

7. **If lot's stock reaches zero**, set `Lot.status = DEPLETED`.

8. Return the inserted movement.

### Concurrency

Wrap every movement in:

```ts
await prisma.$transaction(async (tx) => {
  // lock StockOnHand row
  const [existing] = await tx.$queryRaw`
    SELECT * FROM stock_on_hand
    WHERE item_id = ${itemId} AND branch_id = ${branchId} AND lot_id <=> ${lotId}
    FOR UPDATE
  `;
  // ... validations and writes
}, { isolationLevel: 'Serializable' });
```

Use `<=>` (NULL-safe equal) in MariaDB because `lotId` may be NULL for non-lot-tracked items.

## Costing — Weighted Average

WIND CLINIC uses **weighted average costing per (item, branch)**. Formula recap from above:

```
newAvgCost = ((qtyBefore × avgBefore) + (qtyReceived × unitCostReceived)) / qtyAfter
```

### Edge cases

- **First receipt:** `qtyBefore = 0`, so `newAvgCost = unitCostReceived`. (Avoid divide-by-zero.)
- **Receipt when balance went negative due to data correction:** never permitted by invariants.
- **Decrement (issue/transfer-out):** `unitCost` on the movement = `averageCost` at the time of decrement. **Average cost itself does not change.**
- **Adjustment OUT for damage:** uses current `averageCost` — the cost of the loss.
- **Adjustment IN for found stock:** uses `averageCost` if positive, else `Item.lastCost` (no historical basis).

### Why per-branch?

Two branches receiving the same item from different POs at different prices end up with different valuations. If we used a global weighted average, transferring stock between them would create phantom gains/losses. Per-branch keeps each location's books clean. Transfers don't change global value (see "Transfers" below).

## FEFO — First Expired First Out

When issuing or transferring a lot-tracked item, the system pre-selects lots in order of `expiryDate ASC` (with `manufactureDate ASC` as tiebreaker, then `receivedAt ASC`).

### Algorithm

```ts
// lib/stock/fefo.ts
async function suggestLotsForIssue(input: {
  itemId: string;
  branchId: string;
  qtyNeeded: Decimal;
}): Promise<Array<{ lotId: string; qty: Decimal; expiryDate: Date }>>
```

1. Query all `StockOnHand` rows where `itemId = X`, `branchId = Y`, `qtyOnHand - qtyReserved > 0`, joined to `Lot` filtered to `status = AVAILABLE`.
2. Order by `lot.expiryDate ASC, lot.manufactureDate ASC, lot.receivedAt ASC`.
3. Greedily fill from earliest until `qtyNeeded` is satisfied.
4. Return the proposed allocation. If short, return what's possible plus a `shortfall` indicator.

### Override

The user may override the suggested lot. Override requires:

- Selecting a different available lot from the same item/branch.
- Providing `overrideReason` (free text, required, min 10 chars).

The system stores `fefoOverridden = true` and `overrideReason` on the issue line. Reports surface override rate as a quality metric.

### Lots in `QUARANTINE` or `RECALLED` status

Excluded from FEFO suggestion entirely. Cannot be issued through standard flows.

## Operations

### 1. Goods Receipt

**Input:** branchId, supplierId, lines = [{ itemId, lotNumber, expiryDate, qty, unitCost }]

**Steps:**

1. Validate supplier active, branch active, all items active.
2. Generate `docNumber` via `nextDocNumber('GR', year)` — atomic via DB sequence/counter.
3. Insert `GoodsReceipt` with `status = POSTED`.
4. For each line:
   a. **Upsert Lot** by `(itemId, lotNumber)`. If new, create with `receivedCost = unitCost`. If existing, do not modify cost.
   b. Insert `GoodsReceiptLine`.
   c. Call `postMovement` with `type = RECEIPT`, `qtyDelta = +qty`, `lotId = lot.id`.
5. Compute `invoiceAmount` if not provided: `sum(line.qty * line.unitCost) * (1 + vatRate)`.

**Approval:** None. Receipts post immediately. (Future: large-value receipts could require Manager review.)

### 2. Stock Issue

**Input:** branchId, reason, lines = [{ itemId, lotId?, qty, unitCost? }]

**Steps:**

1. Validate branch, items.
2. For lot-tracked items where `lotId` not supplied, run FEFO. If FEFO can't fill, reject with `INSUFFICIENT_STOCK`.
3. Compute `totalValue = sum(qty * averageCost)` per line, where `averageCost` is read fresh from `StockOnHand`.
4. **Approval check:** if `totalValue > APPROVAL_THRESHOLD_ISSUE` (default ฿3,000), set `status = PENDING_APPROVAL`, create `Approval` record. **Do not post movements yet.**
5. Otherwise set `status = POSTED` and call `postMovement` for each line with `qtyDelta = -qty`.
6. Generate `docNumber` SI-YYYY-NNNN.

**Approval flow:** When Manager approves, the system in a single transaction:
- Re-validates current stock (may have changed).
- Re-runs FEFO if any line was without explicit lot.
- Posts all movements.
- Sets `Approval.status = APPROVED`, `StockIssue.status = POSTED`.

If re-validation fails (stock no longer sufficient), Approval is auto-rejected with reason "stock changed since request".

### 3. Branch Transfer (two-step)

This is the most complex flow. It's worth the complexity because it's how multi-branch reality actually works.

**State machine:**

```
DRAFT → IN_TRANSIT → COMPLETED
                  ↘ DISCREPANCY → COMPLETED (after manager resolution)
                  ↘ CANCELLED (only from DRAFT or DISCREPANCY)
```

#### Step A — Create Transfer (status: DRAFT)

User at source branch fills the form, picks lots (FEFO suggested), saves as DRAFT. No stock effect yet. Can be edited.

#### Step B — Ship Transfer (status: DRAFT → IN_TRANSIT)

User clicks "Ship". For each line, `postMovement` with:
- `type = TRANSFER_OUT`
- `branchId = sourceBranchId`
- `qtyDelta = -qtySent`
- `unitCost = averageCost at source`
- `transferId = T.id`

Source stock is now reduced. The stock is **virtually held in-transit** — not yet at destination.

#### Step C — Receive Transfer (status: IN_TRANSIT → COMPLETED or DISCREPANCY)

User at destination opens the pending transfer, fills `qtyReceived` per line. Three cases:

**(c1) qtyReceived equals qtySent for all lines** → COMPLETED. For each line, `postMovement`:
- `type = TRANSFER_IN`
- `branchId = destBranchId`
- `qtyDelta = +qtyReceived`
- `unitCost = unitCost from TRANSFER_OUT line` (cost basis transfers with the goods)
- `transferId = T.id`

**(c2) qtyReceived less than qtySent for some line** → DISCREPANCY. Post `TRANSFER_IN` for the actual `qtyReceived`. The difference is **not** auto-written off. It sits as a discrepancy awaiting Manager decision.

Manager resolves with one of:
- "Lost in transit" → `Adjustment` of type `THEFT_LOSS` for the difference, posted at source branch (already shipped, never arrived). This is recorded against source because that's where the financial loss occurs.
- "Late shipment, will arrive" → leave as DISCREPANCY, set follow-up date.
- "Counted wrong, recount" → user re-enters `qtyReceived`, system recalculates.

**(c3) qtyReceived greater than qtySent** → DISCREPANCY. This shouldn't happen physically but data-entry mistakes do. Manager reviews. Most likely outcome: edit the receive entry down to `qtySent`.

#### Cost basis on transfer

Transfers do not change company-wide stock value but **can** change per-branch averages because each branch maintains its own average. Example:

```
Source: 10 units @ avg 100 → value 1000
Dest:    5 units @ avg 150 → value 750
Total: 1750

Transfer 5 units from source to dest at unitCost = 100 (source's average):
Source: 5 units @ avg 100 → value 500
Dest: 10 units @ avg 125 → value 1250  (recomputed: (5×150 + 5×100) / 10 = 125)
Total: 1750  ✓ conserved
```

The transfer carries the source's average cost as its `unitCost`. Destination weights it into its own average.

#### Permissions

- Both source and destination users (Stock Officer or Manager) can ship/receive their respective steps.
- Transfer has no approval gate by default. Discrepancies always require Manager.

### 4. Stock Adjustment

**Input:** branchId, reason, lines = [{ itemId, lotId?, qtyDelta, unitCost? }]

**Approval:** Always required. Status starts at `PENDING_APPROVAL`.

**On approval:**
- For positive `qtyDelta`: post `ADJUSTMENT_IN`, unitCost = `Item.lastCost` if branch has no prior balance, else `averageCost`.
- For negative `qtyDelta`: post `ADJUSTMENT_OUT`, unitCost = `averageCost`.

The Manager who approves cannot be the same person who created the adjustment. Enforced server-side.

### 5. Stock Count

**Setup phase:**
1. User creates session: type, branch, optional zone/category filter, blind toggle.
2. System snapshots `StockOnHand` into `CountLine` rows — one per (item, lot) tuple matching the filter, with `systemQty = current qtyOnHand`.
3. Session moves to `IN_PROGRESS`.

**Counting phase:**
1. User enters `countedQty` per line. Lines can be saved one at a time (offline-friendly).
2. On save, system computes `varianceQty = countedQty - systemQty` and `varianceValue = varianceQty * averageCost`.
3. If `abs(varianceQty / systemQty) > VARIANCE_THRESHOLD` (default 5%) OR `abs(varianceValue) > VALUE_THRESHOLD` (default ฿1,000), set `needsRecount = true`.

**Approval phase:**
1. User submits session → status `PENDING_APPROVAL`.
2. Manager reviews. For each line:
   - Approve as-is → variance becomes adjustment.
   - Request recount → user enters `recountedQty`. Variance recomputed using `recountedQty`.
   - Reject line → no adjustment for that line.
3. On full approval, system creates **one** `Adjustment` record (type `COUNT_VARIANCE`) linked to this session, with one `AdjustmentLine` per non-zero approved variance, then posts the corresponding movements.
4. Session status → `COMPLETED`.

**Blind count:** if `isBlind = true`, the `systemQty` field is hidden from the counter UI. The DB still has it; the count screen just doesn't show it. Manager sees both sides on review.

### 6. Recall

**Trigger:** Manager creates a Recall record naming the affected item and lot number(s) and a reason.

**Auto-trace:** System runs:
1. Find all `StockOnHand` rows for the affected lot — identifies where stock is now (`qtyHeld`).
2. Sum `StockMovement` of type `ISSUE` against those lots — identifies what was consumed (`qtyConsumed`).
3. Insert `RecallTrace` per (lot, branch) with these numbers.

**Auto-quarantine:** For each affected lot, set `Lot.status = RECALLED`. This automatically excludes those lots from FEFO and blocks any new issues against them.

**The "downstream" usage in the prototype is mocked** as a count of issue movements with summary by reason and date. A real integration with treatment records is out of scope.

**Resolution:** Manager marks Recall as `RESOLVED` after physical disposal/return. Held stock is written off via `Adjustment` with reason `EXPIRED_WRITE_OFF` (used as a generic "no longer usable" bucket).

## Replenishment Logic

### Low-stock detection (run on demand or scheduled)

For each `(item, branch)` with an active `ReorderRule`:

```
needsReorder =
  strategy == 'MIN_MAX'        ? qtyAvailable < minLevel
: strategy == 'REORDER_POINT'  ? qtyAvailable <= reorderPoint
: false
```

`qtyAvailable = qtyOnHand - qtyReserved`, summed across all lots for that (item, branch).

### Suggested order quantity

```
suggestedQty = maxLevel - qtyAvailable        // for MIN_MAX
            OR maxLevel - qtyAvailable        // for REORDER_POINT (same — top up to max)
```

If `qtyAvailable > maxLevel` (manual override scenario), suggestedQty = 0 (no order needed).

### Expiring-soon detection

For each lot with `status = AVAILABLE` and `qtyOnHand > 0` (joined through `StockOnHand`):

```
daysToExpiry = floor((expiryDate - today) / 1 day)

severity =
  daysToExpiry < 0    ? 'EXPIRED'
: daysToExpiry <= 7   ? 'CRITICAL'
: daysToExpiry <= 30  ? 'WARNING'
: daysToExpiry <= 90  ? 'NOTICE'
: 'HEALTHY'
```

`EXPIRED` lots auto-transition to `Lot.status = EXPIRED` daily (or on first read after expiry). They block from FEFO.

## Approval Thresholds (configurable, default values)

```ts
// lib/stock/thresholds.ts
export const THRESHOLDS = {
  ISSUE_REQUIRES_APPROVAL_VALUE: new Decimal(3000),     // THB
  ADJUSTMENT_ALWAYS_REQUIRES_APPROVAL: true,
  COUNT_VARIANCE_PCT: new Decimal(0.05),                // 5%
  COUNT_VARIANCE_VALUE: new Decimal(1000),              // THB
  EXPIRY_NOTICE_DAYS: 90,
  EXPIRY_WARNING_DAYS: 30,
  EXPIRY_CRITICAL_DAYS: 7,
};
```

Stored as constants in code for the prototype. Future: a `system_settings` table.

## Reservation (limited support)

The schema includes `qtyReserved` but the prototype's reservation usage is minimal:

- Active `Transfer` lines in status `IN_TRANSIT` count as reserved at destination (not at source — at source they're already deducted).
- Pending `StockIssue` in `PENDING_APPROVAL` reserves stock at the source branch.

Reservations do not have their own document type in this prototype. They're computed projections from active states.

## What is NOT a Business Rule (don't put it here)

- UI presentation (formatting, colors, layout) — see `05-ui-design-system.md`
- Authorization (who can do what) — see `03-permissions.md`
- API request/response shapes — see `07-api-contracts.md`

## Test Cases (must pass)

Write these as integration tests once the implementation lands. Each one is a single end-to-end scenario.

1. **Receipt creates stock and computes weighted average.**
2. **Issue without explicit lot picks earliest expiry (FEFO).**
3. **Issue exceeding stock is rejected.**
4. **Issue over ฿3,000 enters PENDING_APPROVAL.**
5. **Issue approved by another user posts movements.**
6. **Issue cannot be approved by its creator.**
7. **Transfer ship reduces source stock and creates IN_TRANSIT state.**
8. **Transfer receive equal to sent → COMPLETED, dest stock increases by full qty.**
9. **Transfer receive less than sent → DISCREPANCY, neither side balanced until resolved.**
10. **Two concurrent issues against the same balance: second fails with INSUFFICIENT_STOCK or version conflict.**
11. **Adjustment requires manager approval; auto-creates movement on approval.**
12. **Count session with variance > 5% flags needsRecount.**
13. **Approved count creates one Adjustment with one line per non-zero variance.**
14. **Recall on a lot sets lot.status = RECALLED and creates RecallTrace per branch.**
15. **Recalled lots are excluded from FEFO suggestion.**
16. **Lot reaching zero qty transitions to DEPLETED.**
17. **Expired lot is excluded from FEFO and surfaces in Expiring Soon as EXPIRED severity.**
