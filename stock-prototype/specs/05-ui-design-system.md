# 05 — UI Design System

## Purpose

Defines visual language and component patterns. Compact density, white background, shadcn/ui primitives, Tailwind utility classes.

## Foundations

### Color tokens (Tailwind theme extension)

Use shadcn's `neutral` base. Add semantic helpers:

```css
/* app/globals.css */
@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 224 8% 12%;
    --muted: 220 14% 96%;
    --muted-foreground: 220 8% 45%;
    --border: 220 13% 90%;
    --input: 220 13% 90%;
    --ring: 224 8% 12%;
    --primary: 224 8% 12%;
    --primary-foreground: 0 0% 100%;
    --secondary: 220 14% 96%;
    --secondary-foreground: 224 8% 12%;
    --accent: 220 14% 94%;
    --accent-foreground: 224 8% 12%;
    --destructive: 0 72% 50%;
    --destructive-foreground: 0 0% 100%;

    /* Custom semantic — status */
    --status-ok: 142 71% 36%;
    --status-ok-bg: 142 71% 95%;
    --status-warn: 38 92% 50%;
    --status-warn-bg: 38 92% 95%;
    --status-danger: 0 72% 50%;
    --status-danger-bg: 0 72% 96%;
    --status-info: 217 91% 50%;
    --status-info-bg: 217 91% 96%;

    --radius: 0.375rem;  /* 6px — slightly tighter than default */
  }

  .dark { /* Future: dark mode. Not used in prototype but variables defined. */ }
}
```

### Typography

- Body: Inter (or system stack as fallback)
- Numbers: Inter with `tabular-nums` font-feature for tables
- Code (lot numbers, SKUs): JetBrains Mono or system mono

```css
.font-tabular { font-variant-numeric: tabular-nums; }
```

Sizes (compact scale):

| Use | Class | Pixel |
|---|---|---|
| Page title | `text-lg font-medium` | 18px |
| Section header | `text-sm font-medium` | 13px |
| Body | `text-sm` | 13px |
| Table cell | `text-xs` | 12px |
| Table header | `text-[11px] font-medium uppercase tracking-wide text-muted-foreground` | 11px |
| Caption / hint | `text-[11px] text-muted-foreground` | 11px |

Never use `font-bold` (700). Stick to `font-normal` (400) and `font-medium` (500).

### Density

Compact throughout:

- Table row height: 32px (`h-8`)
- Table cell padding: `px-2 py-1.5`
- Form input height: 32px (`h-8`)
- Button height (default): 32px; small: 28px (`h-7`)
- Section gap: 12-16px (`gap-3` or `gap-4`)
- Card padding: 12-16px (`p-3` or `p-4`)

## Component Inventory

Build these on top of shadcn primitives. Each one in `components/ui/` (shadcn itself) or `components/stock/` (domain).

### From shadcn/ui (install via CLI)

- `Button`, `Input`, `Label`, `Select`, `Checkbox`, `RadioGroup`, `Switch`, `Textarea`
- `Table`, `Badge`, `Card`, `Separator`
- `Dialog`, `Sheet`, `DropdownMenu`, `Popover`, `Tooltip`
- `Tabs`, `Breadcrumb`
- `Alert`, `Toast` (sonner)
- `Form` (with react-hook-form integration)
- `DatePicker` (compose from Popover + Calendar)
- `Command` (for search/combobox)
- `Pagination`

### Custom domain components (`components/stock/`)

#### `<StatusBadge variant="ok|low|out|expired|warning|info|neutral">`
Tiny rounded-sm pill, 11px text, padded `px-1.5 py-0.5`. Only used inside tables and headers.

```tsx
<StatusBadge variant="low">LOW</StatusBadge>
```

#### `<RoleGate role="BRANCH_MANAGER">{children}</RoleGate>`
Renders children only if current session has the role. Otherwise renders nothing (or fallback).

#### `<CostValue value={decimal} />`
Renders money formatted as `฿1,234.56`. If user lacks `viewCost`, renders `—` (or a small lock icon with tooltip "Manager only").

#### `<QtyValue value={decimal} uom={uom} />`
Renders quantity with unit. `12 vial`, `1,200 piece`. Applies `tabular-nums`.

#### `<DateValue value={date} relative={boolean} />`
Renders date in `Asia/Bangkok`. Default format `2026-05-06`. With `relative`, adds "(7d)" or "(in 30 days)".

#### `<DocLink doc="GR-2026-0001" />`
Auto-links to the right detail page based on prefix.

#### `<DataTable columns={...} data={...} ...>`
Wraps `@tanstack/react-table` with default compact styling, sticky header, row click handler, empty state slot, pagination footer.

#### `<FilterBar>`
Standard horizontal filter strip — search input + 2-4 selects + optional toggles. Used at the top of every list page.

#### `<PageHeader title="..." description="..." actions={...} />`
Standard page title row with breadcrumb above and right-aligned action buttons.

#### `<EmptyState icon={...} title="..." description="..." action={...} />`
For zero-result tables and pages.

#### `<Stat label="..." value={...} hint="..." trend="up|down|flat" />`
Metric card. Used in dashboard and report headers. Compact: `p-3`, label 11px, value 20px.

#### `<MovementTypeBadge type="RECEIPT|ISSUE|TRANSFER_OUT|...">`
Color-coded badge with abbreviated label. RECEIPT=green, ISSUE=blue, TRANSFER=amber, ADJUSTMENT_OUT=red, etc.

#### `<LotPicker itemId={...} branchId={...} qty={...} onChange={...} />`
Renders FEFO suggestion + override capability. Used inside Stock Issue and Transfer line forms.

#### `<ApprovalActions approval={...} />`
For Manager: Approve / Reject buttons with optional decision note. Hidden for the requester.

#### `<DiscrepancyBanner transfer={...} />`
For transfers in `DISCREPANCY` state — explains the situation and shows resolution actions for Manager.

## Layout

### Shell

```
┌─────────────────────────────────────────────────────────┐
│ Sidebar │  Topbar                                       │
│ 220px   ├───────────────────────────────────────────────┤
│         │  Breadcrumb                                   │
│         │  Page header (title · actions)                │
│         │                                               │
│         │  Page content                                 │
│         │                                               │
└─────────────────────────────────────────────────────────┘
```

- Outer max-width: `none` — pages fill available width.
- Content padding: `px-6 py-4`.
- Page sections gap: `space-y-4`.

### Page composition pattern

Most list pages follow this exact structure:

```tsx
<div className="space-y-3">
  <PageHeader title="Stock Overview" actions={<Actions/>} />

  <FilterBar>
    <Search />
    <CategoryFilter />
    <StatusFilter />
    <BranchFilter />
  </FilterBar>

  <Card className="p-0">
    <DataTable ... />
  </Card>
</div>
```

### Detail page pattern

```tsx
<div className="space-y-3">
  <PageHeader title="GR-2026-0001" description="Goods Receipt" actions={<Actions/>} />

  <div className="grid grid-cols-3 gap-3">
    <Card className="col-span-2"><HeaderInfo /></Card>
    <Card><Sidebar /></Card>
  </div>

  <Card><LinesTable /></Card>

  <Card><MovementHistory /></Card>
</div>
```

### Form page pattern (create)

Use a 2-column layout: form on left (2/3), context/help/accounting-impact on right (1/3).

```tsx
<div className="space-y-3">
  <PageHeader title="New Goods Receipt" />
  <div className="grid grid-cols-3 gap-3">
    <div className="col-span-2 space-y-3">
      <Card><HeaderFields /></Card>
      <Card><LineEditor /></Card>
      <FormActions />
    </div>
    <div className="space-y-3">
      <Card><AccountingImpactPreview /></Card>
      <Card><ReceiptHelp /></Card>
    </div>
  </div>
</div>
```

## Tables — The Most Important Surface

Tables drive every list. They must feel light, dense, and readable at small sizes.

### Anatomy

```tsx
<Card className="p-0 overflow-hidden">
  <table className="w-full">
    <thead className="bg-muted/50 border-b text-[11px] uppercase tracking-wide text-muted-foreground">
      <tr>
        <th className="text-left font-medium px-2 py-2">SKU</th>
        ...
      </tr>
    </thead>
    <tbody className="text-xs">
      <tr className="border-b last:border-0 hover:bg-muted/30">
        <td className="px-2 py-1.5 font-mono">BTX-100U</td>
        ...
      </tr>
    </tbody>
  </table>
  <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
    <span>Showing 1-25 of 147</span>
    <Pagination />
  </div>
</Card>
```

### Column conventions

- **First column** is usually the primary identifier (SKU, doc number, lot number) in `font-mono text-[11px]`.
- **Numbers** right-aligned, `tabular-nums`.
- **Dates** in `font-mono text-[11px]` if column is narrow.
- **Status** rightmost or just before "Actions".
- **Actions** column rightmost. Inline buttons of `h-6` (24px).
- Long columns truncate with `truncate` + `title` attribute for hover tooltip.

### Row states

| State | Class |
|---|---|
| Default | (nothing) |
| Hover | `hover:bg-muted/30` |
| Warning row | `bg-[hsl(var(--status-warn-bg))]/40` |
| Danger row | `bg-[hsl(var(--status-danger-bg))]/40` |
| Selected | `bg-accent` |

Use background color sparingly — only when the entire row is in an exceptional state (expired, recalled).

### Sticky header

For long tables, wrap table in `<div className="max-h-[600px] overflow-auto">` and use `<thead className="sticky top-0 ...">`.

## Forms

### Layout

Two columns by default:

```tsx
<div className="grid grid-cols-2 gap-3">
  <div>
    <Label className="text-xs text-muted-foreground mb-1 block">Supplier *</Label>
    <Select>...</Select>
  </div>
  ...
</div>
```

### Validation

- Inline errors below the field: `text-[11px] text-destructive mt-1`.
- Disable submit while invalid.
- Show server errors in a top alert if not field-attributable.

### Line editor (for receipts, issues, transfers)

Editable table inline:

- Each row is a line.
- Tab key moves between cells.
- Enter on the last row creates a new row.
- Delete button in the rightmost column (icon only, `h-6 w-6`).
- Footer row shows totals.

## Color usage

Reserve color for **meaning**:

- **Green (`status-ok`)** — healthy stock, completed transfers, posted receipts.
- **Amber (`status-warn`)** — low stock, expiring within 30 days, pending approvals.
- **Red (`status-danger`)** — expired, recalled, rejected, errors.
- **Blue (`status-info`)** — informational, pending issues, in-transit.
- **Neutral gray** — everything else (default).

Never use color for decoration. Charts excluded — use distinct hues sparingly.

## Iconography

`lucide-react`. Icon sizes:

- In buttons and inline: `h-3.5 w-3.5` (14px).
- In sidebar: `h-4 w-4` (16px).
- In stat cards / large headers: `h-5 w-5` (20px).
- In empty states: `h-10 w-10` (40px), muted color.

Pin a small set per concept:

| Concept | Icon |
|---|---|
| Stock / Inventory | `Package` |
| Receipt | `PackagePlus` |
| Issue | `PackageMinus` |
| Transfer | `ArrowRightLeft` |
| Adjustment | `Scale` |
| Count | `ClipboardList` |
| Lot | `Barcode` |
| Expiry | `Clock` |
| Alert | `AlertTriangle` |
| Recall | `ShieldAlert` |
| Approval | `CheckCircle2` |
| Cost / Money | `Banknote` |
| Branch | `Building2` |
| User | `User` |
| Settings | `Settings` |
| Dashboard | `LayoutDashboard` |

## Loading & Empty States

- **Loading skeleton:** use shadcn `Skeleton` for tables (5-10 rows) and cards. Full-page spinners are forbidden.
- **Empty state:** small icon (40px, muted), 14px title, 12px description, optional primary action button.
- **Error state:** `<Alert variant="destructive">` at the top of the affected section.

## Accessibility minimums

- Every interactive element keyboard-reachable.
- Form labels properly associated (`<Label htmlFor>` or wrapping).
- Focus rings visible (shadcn defaults are good — don't disable `focus-visible:ring`).
- Color is never the only signal — always pair with text or icon.

## Confirmation dialogs

For destructive or irreversible actions:

```tsx
<Dialog>
  <DialogContent className="max-w-md">
    <DialogTitle>Confirm write-off</DialogTitle>
    <DialogDescription>
      This will permanently mark <strong>1 unit of Profhilo (Lot PF25081)</strong> as expired.
      This is a financial loss of <strong>฿4,500</strong> and requires Manager approval.
    </DialogDescription>
    <DialogFooter>
      <Button variant="outline">Cancel</Button>
      <Button variant="destructive">Submit for approval</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

Always show:
1. What's about to happen.
2. The financial impact (if cost-visible).
3. Whether it requires approval.

## Toasts

Use `sonner`. Three variants:

```tsx
toast.success('Receipt GR-2026-0123 posted');
toast.warning('Variance over 5% — recount required on 3 lines');
toast.error('Insufficient stock for Botox 100u');
```

Auto-dismiss in 4s for success, 6s for warning, manual-dismiss for error.

## Brand surface

The application uses `--primary: 224 8% 12%` (near-black). The "WIND" brand color (`#c8967a` accent from earlier WIND CLINIC mockups) is **not** used in the stock module — this is an internal operations tool, not a customer-facing surface. Stay neutral.

The WIND logo treatment in the sidebar is a small black square with a white "W". That's it.
