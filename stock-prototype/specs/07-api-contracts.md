# 07 — API Contracts

## Purpose

Defines every API endpoint, its request shape, response shape, and error conditions. All endpoints live under `app/api/`.

## Conventions

### Response envelope

Every successful response:

```ts
{ ok: true, data: T }
```

Every error response:

```ts
{
  ok: false,
  error: {
    code: 'ERROR_CODE',
    message: 'Human-readable message',
    details?: { ... }       // field errors, etc.
  }
}
```

HTTP status codes still apply (200/201 for success, 4xx/5xx for errors). Frontend should check `ok` field, not just status.

### Error codes

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Invalid request body / params |
| `UNAUTHORIZED` | 401 | No session |
| `FORBIDDEN` | 403 | Session exists, insufficient role |
| `NOT_FOUND` | 404 | Entity not found |
| `CONFLICT` | 409 | Duplicate, version mismatch |
| `INSUFFICIENT_STOCK` | 422 | Would violate stock invariants |
| `BUSINESS_RULE_ERROR` | 422 | Other business rule failure |
| `INTERNAL_ERROR` | 500 | Unexpected |

### Decimals over the wire

All monetary and quantity values transmitted as **strings** in JSON. Server uses `Prisma.Decimal.toString()`. Client reconstructs with `new Decimal(s)` (decimal.js) or formats directly.

```json
{ "qtyOnHand": "12.0000", "averageCost": "8500.0000" }
```

### Dates over the wire

ISO-8601 strings, UTC. Display layer handles `Asia/Bangkok` conversion.

### Pagination

```
GET /api/things?cursor=<id>&limit=25
→ { ok: true, data: { items: [...], nextCursor: '...', hasMore: true } }
```

Or for offset pagination on small datasets:

```
GET /api/things?page=1&pageSize=25
→ { ok: true, data: { items: [...], total: 147, page: 1, pageSize: 25 } }
```

Use offset for prototype simplicity unless a list could exceed 1000 rows (then cursor).

### zod schemas — shared

Define request/response schemas in `lib/schemas/` and reuse on both client and server.

```ts
// lib/schemas/receipt.ts
import { z } from 'zod';
import { decimalString } from './shared';

export const createReceiptSchema = z.object({
  branchId: z.string().cuid(),
  supplierId: z.string().cuid(),
  poReference: z.string().optional(),
  invoiceNumber: z.string().optional(),
  invoiceAmount: decimalString.optional(),
  isVatIncluded: z.boolean().default(true),
  vatRate: decimalString.default('7'),
  receivedDate: z.string().datetime(),
  notes: z.string().optional(),
  lines: z.array(z.object({
    itemId: z.string().cuid(),
    lotNumber: z.string().min(1),
    manufactureDate: z.string().datetime().optional(),
    expiryDate: z.string().datetime(),
    qty: decimalString,
    unitCost: decimalString,
    notes: z.string().optional(),
  })).min(1),
});

export type CreateReceiptInput = z.infer<typeof createReceiptSchema>;
```

## Endpoints

### Auth

#### `POST /api/auth/login`
Mock auth — pick a user from the seeded list.

Request:
```ts
{ userId: string }
```

Response:
```ts
{
  user: {
    id, fullName, email, role, branchId, branchName
  }
}
```

Side effect: sets `wind_stock_session` cookie (httpOnly, sameSite=lax, signed) containing `userId`.

#### `POST /api/auth/logout`
Clears the cookie. Returns `{ ok: true }`.

#### `GET /api/auth/me`
Returns the current session's user.

---

### Items

#### `GET /api/items`

Query params: `q`, `categoryId`, `isActive` (bool), `lotTrackedOnly` (bool), `page`, `pageSize`.

Response:
```ts
{
  items: Array<{
    id, sku, name, brand, categoryId, categoryName,
    trackingMode, baseUom, isColdChain, isControlled,
    lastCost?, // Manager only
    isActive, createdAt, updatedAt
  }>,
  total, page, pageSize
}
```

#### `GET /api/items/[id]`
Full item with category, recent movements (last 20), reorder rules per branch (Manager).

#### `POST /api/items` [BM only]
Create item.

#### `PATCH /api/items/[id]` [BM only]
Update item.

#### `DELETE /api/items/[id]` [BM only]
Soft delete (sets `deletedAt`). Server-side check: cannot delete if item has any non-zero `StockOnHand` row.

---

### Stock

#### `GET /api/stock`

Query params: `branchId` (Manager only — defaults to user's), `categoryId`, `status` (ok|low|out|expiring|expired), `q`, `lotTrackedOnly`, `page`, `pageSize`.

Returns aggregated stock per (item, branch) — sums across lots.

```ts
{
  items: Array<{
    itemId, sku, name, brand, categoryName,
    branchId, branchName,
    qtyOnHand, qtyReserved, qtyAvailable,    // strings (decimal)
    averageCost?,                              // Manager only
    totalValue?,                               // Manager only
    reorderPoint, minLevel, maxLevel,
    status: 'OK'|'LOW'|'OUT'|'EXPIRING'|'EXPIRED',
    nextExpiryDate?: string | null,
    daysToNextExpiry?: number | null,
    lotCount: number
  }>,
  total, page, pageSize
}
```

#### `GET /api/stock/[itemId]`

Detail for one item across branches and lots.

```ts
{
  item: { ... },
  byBranch: Array<{ branchId, branchName, qtyOnHand, qtyReserved, averageCost? }>,
  byLot: Array<{ lotId, lotNumber, branchId, branchName, qtyOnHand, expiryDate, daysToExpiry, status }>,
  reorderRules: Array<{ branchId, ... }>,    // Manager only
  recentMovements: Array<MovementSummary>
}
```

---

### Lots

#### `GET /api/lots`

Query params: `q`, `severity` (expired|critical|warning|notice|healthy), `branchId`, `itemId`, `status` (Lot status), `sort` (default `expiry-asc` for FEFO), `page`, `pageSize`.

```ts
{
  lots: Array<{
    id, lotNumber, itemId, itemName,
    manufactureDate?, expiryDate, daysToExpiry,
    qtyOnHand,                                 // sum across branches if no branchId filter
    locations: Array<{ branchId, branchName, zoneCode?, qty }>,
    status, supplierName?, severity
  }>,
  total, page, pageSize
}
```

#### `GET /api/lots/[id]`
Lot detail with full movement history.

#### `GET /api/lots/fefo-suggest`
For lot picker. Given `itemId`, `branchId`, `qty`, returns ordered list of lots that would be picked.

```
GET /api/lots/fefo-suggest?itemId=X&branchId=Y&qty=5

→ {
  suggestion: [
    { lotId, lotNumber, qtyToTake, expiryDate, daysToExpiry, qtyAvailable }
  ],
  shortfall: '0'                              // qty short of demand, '0' if covered
}
```

---

### Goods Receipts

#### `GET /api/movements/receipts`
List with filters `from`, `to`, `branchId`, `supplierId`, `status`, `q`, `page`, `pageSize`.

#### `GET /api/movements/receipts/[id]`
Full detail with lines and resulting movements.

#### `POST /api/movements/receipts`
Create + post receipt. Body: `createReceiptSchema`.

Side effects:
- Generates `docNumber` (atomic counter).
- Upserts lots.
- Posts `RECEIPT` movements.
- Recomputes weighted average per (item, branch).
- Returns full receipt detail.

Errors:
- `VALIDATION_ERROR` (zod failure)
- `BUSINESS_RULE_ERROR` if lot conflict (same lot number, different expiry).

---

### Stock Issues

#### `GET /api/movements/issues`
List with `from`, `to`, `branchId`, `reason`, `status`, `q`.

#### `GET /api/movements/issues/[id]`

#### `POST /api/movements/issues`
Create issue. Body:
```ts
{
  branchId, reason, reference?, occurredAt?, notes?,
  lines: [{ itemId, lotId?, qty, fefoOverridden?, overrideReason? }]
}
```

Server logic:
1. Resolve missing `lotId` via FEFO.
2. Compute `totalValue`. If > threshold and user is SO → status PENDING_APPROVAL, create Approval.
3. Otherwise post movements immediately.
4. Return issue with status.

Errors:
- `INSUFFICIENT_STOCK` with details `{ itemId, requested, available }`.
- `BUSINESS_RULE_ERROR` if FEFO override missing reason.

#### `POST /api/movements/issues/[id]/approve` [BM only, not own]
Body: `{ decisionNote?: string }`. Posts movements, marks Approval APPROVED.

#### `POST /api/movements/issues/[id]/reject` [BM only, not own]
Body: `{ decisionNote: string }` (required for reject).

---

### Transfers

#### `GET /api/movements/transfers`
List with `direction` (out|in|both), `status`, `branchId`, etc.

#### `GET /api/movements/transfers/[id]`

#### `POST /api/movements/transfers`
Create transfer (status DRAFT). Body:
```ts
{
  sourceBranchId, destBranchId, notes?,
  lines: [{ itemId, lotId?, qtySent }]
}
```

Returns transfer in DRAFT.

#### `POST /api/movements/transfers/[id]/ship`
Move DRAFT → IN_TRANSIT. Posts `TRANSFER_OUT` movements.

#### `POST /api/movements/transfers/[id]/receive`
Move IN_TRANSIT → COMPLETED or DISCREPANCY. Body:
```ts
{
  lines: [{ transferLineId, qtyReceived, discrepancyNote? }]
}
```

Posts `TRANSFER_IN` movements at `qtyReceived`. If any line `qtyReceived !== qtySent`, status becomes DISCREPANCY.

#### `POST /api/movements/transfers/[id]/resolve` [BM only]
Resolve discrepancy.
```ts
{
  resolution: 'LOST_IN_TRANSIT' | 'RECOUNT' | 'EDIT_RECEIVED',
  // For LOST_IN_TRANSIT: server creates Adjustment at source for the difference.
  // For RECOUNT or EDIT_RECEIVED: lines must be re-supplied.
  lines?: [{ transferLineId, qtyReceived }],
  decisionNote: string
}
```

#### `POST /api/movements/transfers/[id]/cancel`
Allowed only in DRAFT or DISCREPANCY (the latter rare — only after Manager intervention to roll back).

---

### Adjustments

#### `GET /api/movements/adjustments`
List.

#### `GET /api/movements/adjustments/[id]`

#### `POST /api/movements/adjustments`
Always creates as PENDING_APPROVAL. Body:
```ts
{
  branchId, reason, occurredAt?, notes,
  countSessionId?,                            // if originated from a count
  lines: [{ itemId, lotId?, qtyDelta }]
}
```

#### `POST /api/movements/adjustments/[id]/approve` [BM, not own]
Posts movements.

#### `POST /api/movements/adjustments/[id]/reject` [BM, not own]

---

### Movements ledger (read-only union)

#### `GET /api/movements`
Combined ledger across all types.

Query params: `from`, `to`, `branchId`, `itemId`, `type` (multi-select), `q`, `page`.

Response:
```ts
{
  movements: Array<{
    id, type, occurredAt, itemId, itemName, branchName,
    lotNumber?, qtyDelta, unitCost?, totalCost?,    // costs Manager-only
    docType, docNumber,                              // e.g., 'GR' / 'GR-2026-0001'
    createdByName, notes
  }>,
  total, page, pageSize,
  // Footer aggregates for the filtered set:
  summary: {
    totalIn, totalOut, netChange,
    totalValueIn?, totalValueOut?                    // Manager only
  }
}
```

---

### Counts

#### `GET /api/counts`
List sessions.

#### `GET /api/counts/[id]`
Session with all lines and progress.

#### `POST /api/counts`
Create session + snapshot. Body:
```ts
{
  type: 'FULL'|'CYCLE'|'SPOT',
  branchId, zoneFilter?, categoryFilter?,
  isBlind: boolean, scheduledAt?, notes?
}
```

#### `PATCH /api/counts/[id]/lines/[lineId]`
Update counted/recounted qty for a single line. Body:
```ts
{ countedQty?: string, recountedQty?: string, notes?: string }
```

Server recomputes variance.

#### `POST /api/counts/[id]/submit`
Move IN_PROGRESS → PENDING_APPROVAL. Server validates all lines have `countedQty`.

#### `POST /api/counts/[id]/approve` [BM, not own]
Generates `Adjustment` from approved variances. Sets session COMPLETED.
```ts
{
  // Per-line decisions:
  lineDecisions: [{ lineId, decision: 'APPROVE'|'RECOUNT'|'REJECT', recountedQty?, note? }],
  decisionNote?: string
}
```

#### `POST /api/counts/[id]/cancel`

---

### Approvals (Manager inbox)

#### `GET /api/approvals`
Returns pending approvals visible to current user (excludes user's own requests).

```ts
{
  approvals: Array<{
    id, subjectType, subjectId, subjectDocNumber,
    requestedByName, requestedAt, requestReason?,
    branchName, totalValue?,                          // Manager always sees
    summary: string                                    // e.g. '3 items, ฿4,500'
  }>
}
```

---

### Reorder & Alerts

#### `GET /api/alerts/low-stock`
```ts
{
  items: Array<{
    itemId, sku, name, branchId, branchName,
    qtyAvailable, reorderPoint, minLevel, maxLevel,
    suggestedQty, lastSupplierName?, leadTimeDays
  }>
}
```

#### `GET /api/alerts/expiring`
```ts
{
  lots: Array<{
    lotId, lotNumber, itemName, branchName,
    qtyOnHand, expiryDate, daysToExpiry, severity
  }>
}
```

#### `GET /api/alerts/po-suggestions`
Aggregates low-stock by supplier so the result is a list of suggested POs.

```ts
{
  suggestions: Array<{
    supplierId, supplierName,
    branchId, branchName,
    lines: Array<{ itemId, sku, name, suggestedQty, estimatedCost? }>,
    totalEstimatedCost?
  }>
}
```

#### `GET /api/alerts/po-suggestions/export.csv`
Streams CSV.

#### `GET /api/reorder-rules` [BM]
List rules.

#### `PATCH /api/reorder-rules/[id]` [BM]
Update.

#### `POST /api/reorder-rules` [BM]
Create.

---

### Recall

#### `GET /api/recall/trace?lotNumber=X[&itemId=Y]`
The lot trace tool — returns upstream/current/downstream summary.

```ts
{
  lot: { id, lotNumber, itemId, itemName, expiryDate, mfgDate, status },
  upstream: { supplierName?, receiptDocNumber, receivedDate, qtyReceived, unitCost? },
  current: {
    totalQty,
    byBranch: [{ branchId, branchName, qty, status }]
  },
  downstream: {
    totalIssued,
    byReason: [{ reason, count, totalQty }],
    byMonth: [{ month, count, totalQty }]
    // No patient-level detail in prototype.
  }
}
```

#### `GET /api/recall`
List active and historic recalls.

#### `GET /api/recall/[id]`

#### `POST /api/recall` [BM]
Initiate recall. Body:
```ts
{
  affectedItemId, affectedLotNumbers: string[], reason, source: 'supplier'|'internal'|'regulator'
}
```

#### `POST /api/recall/[id]/resolve` [BM]
Body: `{ note: string }`.

---

### Reports

#### `GET /api/reports/movement-ledger?itemId=X[&branchId&from&to]`
Single-item ledger.

#### `GET /api/reports/valuation?asOf=DATE[&branchId]` [BM]

#### `GET /api/reports/slow-moving?days=90[&branchId]` [BM]

#### `GET /api/reports/shrinkage?from&to[&branchId]` [BM]

#### `GET /api/reports/accounting-export?period=YYYY-MM[&branchId]` [BM]
Returns the journal entries data for the period. See `09-accounting-export.md`.

#### `GET /api/reports/accounting-export/download.csv` [BM]
CSV download of same.

---

### Master Data

#### `GET /api/branches`
List branches (filtered by what user can see).

#### `GET /api/zones?branchId=X`

#### `GET /api/categories`
Hierarchy.

#### `GET /api/suppliers`

#### `POST /api/suppliers` / `PATCH /api/suppliers/[id]`

#### `GET /api/users`
Returns the seeded users (for the login dropdown).

---

## Implementation pattern

Every route handler follows this skeleton:

```ts
// app/api/movements/issues/route.ts
import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { branchScope } from '@/lib/scope';
import { prisma } from '@/lib/db';
import { createIssue } from '@/lib/stock/issue';
import { ok, err } from '@/lib/response';
import { createIssueSchema } from '@/lib/schemas/issue';

export async function POST(req: Request) {
  try {
    const session = await getSession();
    const body = await req.json();
    const input = createIssueSchema.parse(body);

    branchScope(session, input.branchId);    // throws FORBIDDEN if violated

    const issue = await createIssue(session, input);
    return ok(issue, 201);
  } catch (e) {
    return err(e);
  }
}
```

Errors are caught in the wrapper `err()` helper which translates known typed errors to HTTP responses.

## Idempotency

For posting movements, allow optional `idempotencyKey` header. Server stores last 24h of keys per user; replay returns previous response. Implement in Phase 3+.
