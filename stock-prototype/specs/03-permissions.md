# 03 — Permissions

## Purpose

Two roles only: `STOCK_OFFICER` and `BRANCH_MANAGER`. Hardcoded, no UI to manage permissions. Both client and server enforce.

## Roles

### STOCK_OFFICER
- Day-to-day operator. Does receipts, issues, transfers, counts.
- Scoped to a single branch (their assigned `branchId`).
- Cannot see costs or stock value figures.
- Cannot approve their own (or anyone's) requests.

### BRANCH_MANAGER
- Oversees one branch but can view (read) all branches.
- Approves issues over threshold, all adjustments, count variances.
- Sees costs, valuations, financial KPIs.
- Manages reorder rules and limited settings.

## Permission Matrix

Format: ✅ allowed · 🟡 allowed with limit · ❌ denied · 👁 read-only

| Capability | Stock Officer | Branch Manager |
|---|:---:|:---:|
| **Identity & navigation** | | |
| Switch branch context (in topbar) | ❌ (locked to assigned) | ✅ (any branch) |
| **Inventory — read** | | |
| View Stock Overview | ✅ own branch | ✅ all branches |
| View Item master | ✅ | ✅ |
| View Lot & Expiry | ✅ own branch | ✅ all branches |
| View `averageCost`, `unitCost`, `totalValue` anywhere | ❌ | ✅ |
| View Stock Aging | ❌ | ✅ |
| **Inventory — write** | | |
| Create / edit Item master | ❌ | ✅ |
| Edit `Item.lastCost`, `Item.imageUrl`, descriptive fields | ❌ | ✅ |
| Mark Item inactive | ❌ | ✅ |
| **Movements** | | |
| Create Goods Receipt (POSTED) | ✅ own branch | ✅ any branch |
| Create Stock Issue ≤ ฿3,000 | ✅ own branch (auto-post) | ✅ |
| Create Stock Issue > ฿3,000 | ✅ creates as PENDING | ✅ creates as PENDING |
| Approve Stock Issue (any value) | ❌ | ✅ if not own creation |
| Override FEFO suggestion | ✅ with reason | ✅ with reason |
| Create Branch Transfer | ✅ from own branch | ✅ from any |
| Ship Transfer | ✅ from own branch | ✅ |
| Receive Transfer | ✅ at own branch | ✅ |
| Resolve Transfer Discrepancy | ❌ | ✅ |
| Create Adjustment (any reason) | ✅ creates as PENDING | ✅ creates as PENDING |
| Approve Adjustment | ❌ | ✅ if not own creation |
| **Stock Count** | | |
| Create Count Session | ✅ own branch | ✅ any |
| Enter `countedQty` | ✅ own branch | ✅ |
| Enter `recountedQty` | ✅ own branch | ✅ |
| Submit session for approval | ✅ | ✅ |
| Approve Count Session | ❌ | ✅ if not own creation |
| **Alerts & Replenishment** | | |
| View Low Stock list | ✅ own branch | ✅ all |
| View Expiring Soon | ✅ own branch | ✅ all |
| Generate PO Suggestion | ✅ for own branch | ✅ |
| Export PO Suggestion CSV | ✅ | ✅ |
| Edit Reorder Rules (min/max/ROP/safety/lead) | ❌ | ✅ |
| **Recall** | | |
| View Active Recalls | ✅ own branch | ✅ all |
| Run Lot Trace (read-only) | ✅ | ✅ |
| Initiate Recall | ❌ | ✅ |
| Resolve Recall | ❌ | ✅ |
| **Reports** | | |
| Stock Movement Ledger (qty only) | ✅ own branch | ✅ all |
| Stock Movement Ledger (with cost/value) | ❌ | ✅ |
| Stock Valuation Report | ❌ | ✅ |
| Slow Moving / Dead Stock | ❌ | ✅ |
| Shrinkage Report | ❌ | ✅ |
| Accounting Export (read journal) | ❌ | ✅ |
| Accounting Export (download CSV) | ❌ | ✅ |
| **Settings** | | |
| View Branches / Zones | 👁 own branch | ✅ all (CRUD zones) |
| Suppliers | ✅ CRUD | ✅ CRUD |
| Categories | 👁 | ✅ CRUD |
| Reorder Rules | 👁 own branch | ✅ CRUD |

## Cross-cutting Rules

### Self-approval is forbidden

Server-enforced: `Approval.requestedById !== Approval.approvedById`. UI hides the Approve button on the user's own requests with hint text "Awaiting another manager".

### Cost visibility is binary

If a user lacks cost permission:
- API responses **strip** all cost-bearing fields. They are not present in JSON at all (not just hidden client-side).
- Stripped fields: `unitCost`, `averageCost`, `totalCost`, `lineTotal`, `totalValue`, `varianceValue`, `lastCost`, `receivedCost`, `qtyReserved` value impact.
- Reports that would expose cost return `403` for the whole report.
- Quantity-only versions of the same reports are available.

### Branch scoping

Stock Officer's `branchId` is taken from `User.branchId`. All API queries automatically filter by this branch unless the user is `BRANCH_MANAGER` and provides an explicit override.

The topbar branch switcher:
- Stock Officer: shows their branch name as static label.
- Branch Manager: shows a `<Select>` of all branches, including "All branches" for cross-branch reads.

### Pending action visibility

The "Approvals" sidebar item with badge count appears **only** for `BRANCH_MANAGER`. The badge counts approvals where `requestedById !== currentUser.id` AND `status = PENDING`.

## Implementation

### Mock auth

`lib/auth.ts` exports a tiny mock session helper:

```ts
type Session = {
  user: {
    id: string;
    fullName: string;
    role: 'STOCK_OFFICER' | 'BRANCH_MANAGER';
    branchId: string;
    branchName: string;
  };
};

// Reads from cookie 'wind_stock_session' (set on login page).
// Throws AuthorizationError if missing.
export async function getSession(): Promise<Session>;
```

Login page (`/login`) is a form with two dropdowns: pick a seeded user, pick a branch (Manager only). Submitting sets the cookie and redirects to dashboard.

Logout clears the cookie.

### Permission helper

```ts
// lib/permissions.ts
export const can = {
  viewCost: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  approveIssue: (s: Session, issue: { createdById: string }) =>
    s.user.role === 'BRANCH_MANAGER' && issue.createdById !== s.user.id,
  approveAdjustment: (s: Session, adj: { createdById: string }) =>
    s.user.role === 'BRANCH_MANAGER' && adj.createdById !== s.user.id,
  switchBranch: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  manageReorderRules: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  initiateRecall: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  // ...
};
```

Use throughout API routes:

```ts
const session = await getSession();
if (!can.viewCost(session)) {
  // strip cost fields from response
}
```

And in UI:

```tsx
{can.viewCost(session) && <td>{formatMoney(line.unitCost)}</td>}
```

### Server-side scoping helper

```ts
// lib/scope.ts
export function branchScope(session: Session, requestedBranchId?: string) {
  if (session.user.role === 'STOCK_OFFICER') {
    if (requestedBranchId && requestedBranchId !== session.user.branchId) {
      throw new AuthorizationError('Cross-branch access denied');
    }
    return session.user.branchId;
  }
  // Manager: returns requested branch, or undefined for all-branch reads
  return requestedBranchId;
}
```

Every API route that touches stock data must call `branchScope` and apply the result to its `where` clause.

### Hardcoded users (seeded)

See `08-seed-data.md`. Five seeded users:

| Email | Role | Branch |
|---|---|---|
| `manager@wind.local` | BRANCH_MANAGER | (Central — but can switch) |
| `officer.cwh@wind.local` | STOCK_OFFICER | Central Warehouse |
| `officer.tlr@wind.local` | STOCK_OFFICER | Thonglor |
| `officer.ask@wind.local` | STOCK_OFFICER | Asoke |
| `officer.ctl@wind.local` | STOCK_OFFICER | Central |

## Edge Cases

- **What if a Manager is assigned to a branch?** They still see all branches. The `branchId` on the Manager user is just a default for create-actions (e.g., default destination on a transfer form).
- **What if a user changes role mid-session?** Out of scope. Sessions are simple cookies. In production this would be a JWT with role claim.
- **What about a "view-only" role?** Not in scope for prototype. Add later by introducing `STOCK_VIEWER`.
