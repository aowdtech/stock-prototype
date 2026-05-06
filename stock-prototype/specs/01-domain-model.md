# 01 — Domain Model

## Purpose

This is the canonical data model for the WIND CLINIC Stock prototype. It is small enough to fit in head, but covers every feature in scope. When in doubt, this file wins over verbal descriptions elsewhere.

## Entity Map (Conceptual)

```
Branch ───────────────┐
                      │
Item ── ItemCategory  │
  │                   │
  ├── Lot ────────────┤
  │                   │
  └── ReorderRule ────┤
                      │
                      ├── StockOnHand (item × branch × lot)
                      │
                      ├── StockMovement (immutable ledger)
                      │       │
                      │       ├─ links to: GoodsReceipt
                      │       ├─ links to: StockIssue
                      │       ├─ links to: Transfer (two movements)
                      │       └─ links to: Adjustment / CountSession
                      │
                      └── Reservation (soft hold)

User ── Role ── Branch (assigned)

Supplier ── GoodsReceipt
CountSession ── CountLine ── Adjustment (auto)
Recall ── RecallTrace
```

## Identifiers & Conventions

- All entity IDs: `String @id @default(cuid())` — except `StockMovement` which uses `BigInt @id @default(autoincrement())` for write-volume.
- All tables: `@@map("snake_case_name")`.
- All columns: `@map("snake_case")` so DB stays snake but TS stays camel.
- Timestamps: every entity has `createdAt`, `updatedAt`. Audited entities also have `createdById`, `updatedById`.
- Soft delete: `deletedAt DateTime?` on entities that may be retired (Item, Supplier). Movements never soft-delete.

## Prisma Schema

The full schema below should be saved as `prisma/schema.prisma`.

```prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["fullTextSearch", "fullTextIndex"]
}

datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
  relationMode = "foreignKeys"
}

// ============================================================================
// IDENTITY & ACCESS
// ============================================================================

enum UserRole {
  STOCK_OFFICER
  BRANCH_MANAGER
}

model User {
  id           String    @id @default(cuid())
  email        String    @unique
  fullName     String    @map("full_name")
  role         UserRole
  branchId     String?   @map("branch_id")
  branch       Branch?   @relation(fields: [branchId], references: [id])
  isActive     Boolean   @default(true) @map("is_active")
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")

  movementsCreated    StockMovement[] @relation("MovementCreatedBy")
  approvalsApproved   Approval[]      @relation("ApprovalApprovedBy")
  approvalsRequested  Approval[]      @relation("ApprovalRequestedBy")

  @@index([branchId])
  @@map("users")
}

// ============================================================================
// LOCATION
// ============================================================================

enum BranchType {
  CENTRAL_WAREHOUSE
  CLINIC_BRANCH
}

model Branch {
  id           String      @id @default(cuid())
  code         String      @unique               // "CWH", "TLR", "ASK", "CTL"
  name         String                             // "Central Warehouse"
  type         BranchType
  address      String?     @db.Text
  phone        String?
  isActive     Boolean     @default(true) @map("is_active")
  createdAt    DateTime    @default(now()) @map("created_at")
  updatedAt    DateTime    @updatedAt @map("updated_at")

  zones                Zone[]
  users                User[]
  stockOnHand          StockOnHand[]
  movements            StockMovement[]
  goodsReceipts        GoodsReceipt[]
  stockIssues          StockIssue[]
  transfersOut         Transfer[]      @relation("TransferSource")
  transfersIn          Transfer[]      @relation("TransferDestination")
  adjustments          Adjustment[]
  countSessions        CountSession[]
  reorderRules         ReorderRule[]

  @@map("branches")
}

model Zone {
  id           String    @id @default(cuid())
  branchId     String    @map("branch_id")
  branch       Branch    @relation(fields: [branchId], references: [id], onDelete: Cascade)
  code         String                             // "MAIN", "COLD", "QUAR"
  name         String                             // "Cold storage 2-8°C"
  isColdChain  Boolean   @default(false) @map("is_cold_chain")
  isQuarantine Boolean   @default(false) @map("is_quarantine")
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")

  stockOnHand  StockOnHand[]

  @@unique([branchId, code])
  @@map("zones")
}

// ============================================================================
// ITEM MASTER
// ============================================================================

enum TrackingMode {
  NONE              // consumables — no lot or expiry
  LOT_AND_EXPIRY    // pharma, filler, botox
  SERIAL            // not used in prototype but reserved
}

enum UomType {
  PIECE
  VIAL
  SYRINGE
  AMPOULE
  BOX
  BOTTLE
  ML
  G
}

model ItemCategory {
  id          String    @id @default(cuid())
  code        String    @unique                  // "BTX", "FIL", "SKB"
  name        String                              // "Botulinum Toxin"
  parentId    String?   @map("parent_id")
  parent      ItemCategory?  @relation("CategoryParent", fields: [parentId], references: [id])
  children    ItemCategory[] @relation("CategoryParent")
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  items       Item[]

  @@map("item_categories")
}

model Item {
  id              String        @id @default(cuid())
  sku             String        @unique
  barcode         String?       @unique
  name            String
  brand           String?
  description     String?       @db.Text
  categoryId      String        @map("category_id")
  category        ItemCategory  @relation(fields: [categoryId], references: [id])
  trackingMode    TrackingMode  @default(NONE) @map("tracking_mode")
  isColdChain     Boolean       @default(false) @map("is_cold_chain")
  isControlled    Boolean       @default(false) @map("is_controlled")     // อย. controlled
  baseUom         UomType       @map("base_uom")                            // unit of stocking & display
  // Average cost is maintained per branch on StockOnHand; this is the company-wide last-known.
  lastCost        Decimal       @default(0) @db.Decimal(18, 4) @map("last_cost")
  imageUrl        String?       @map("image_url")
  isActive        Boolean       @default(true) @map("is_active")
  deletedAt       DateTime?     @map("deleted_at")
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @updatedAt @map("updated_at")

  lots          Lot[]
  stockOnHand   StockOnHand[]
  movements     StockMovement[]
  reorderRules  ReorderRule[]

  @@index([categoryId])
  @@index([isActive])
  @@map("items")
}

// ============================================================================
// LOT / EXPIRY
// ============================================================================

enum LotStatus {
  AVAILABLE
  QUARANTINE
  RECALLED
  EXPIRED
  DEPLETED
}

model Lot {
  id            String     @id @default(cuid())
  itemId        String     @map("item_id")
  item          Item       @relation(fields: [itemId], references: [id])
  lotNumber     String                                                    // supplier-issued
  manufactureDate DateTime?  @map("manufacture_date") @db.Date
  expiryDate    DateTime   @map("expiry_date") @db.Date
  receivedAt    DateTime   @default(now()) @map("received_at")
  receivedCost  Decimal    @db.Decimal(18, 4) @map("received_cost")        // cost per base unit at receipt
  supplierId    String?    @map("supplier_id")
  supplier      Supplier?  @relation(fields: [supplierId], references: [id])
  status        LotStatus  @default(AVAILABLE)
  notes         String?    @db.Text
  createdAt     DateTime   @default(now()) @map("created_at")
  updatedAt     DateTime   @updatedAt @map("updated_at")

  stockOnHand   StockOnHand[]
  movements     StockMovement[]
  recallTraces  RecallTrace[]

  @@unique([itemId, lotNumber])
  @@index([expiryDate])
  @@index([status])
  @@map("lots")
}

// ============================================================================
// STOCK STATE — projection of movements
// ============================================================================

model StockOnHand {
  id            String    @id @default(cuid())
  itemId        String    @map("item_id")
  item          Item      @relation(fields: [itemId], references: [id])
  branchId      String    @map("branch_id")
  branch        Branch    @relation(fields: [branchId], references: [id])
  zoneId        String?   @map("zone_id")
  zone          Zone?     @relation(fields: [zoneId], references: [id])
  lotId         String?   @map("lot_id")
  lot           Lot?      @relation(fields: [lotId], references: [id])
  qtyOnHand     Decimal   @default(0) @db.Decimal(18, 4) @map("qty_on_hand")
  qtyReserved   Decimal   @default(0) @db.Decimal(18, 4) @map("qty_reserved")
  // Computed in queries: qtyAvailable = qtyOnHand - qtyReserved
  averageCost   Decimal   @default(0) @db.Decimal(18, 4) @map("average_cost")
  // Optimistic lock — increment on every update; reject stale writes.
  version       Int       @default(0)
  updatedAt     DateTime  @updatedAt @map("updated_at")

  @@unique([itemId, branchId, lotId], name: "unique_stock_position")
  @@index([branchId, itemId])
  @@map("stock_on_hand")
}

// ============================================================================
// STOCK MOVEMENT — immutable ledger
// ============================================================================

enum MovementType {
  RECEIPT          // inbound from supplier
  ISSUE            // outbound (used / damaged / sample)
  TRANSFER_OUT
  TRANSFER_IN
  ADJUSTMENT_IN
  ADJUSTMENT_OUT
  COUNT_ADJUSTMENT // generated by approved count variance
  RECALL_HOLD      // moves stock to QUARANTINE virtually
}

enum MovementStatus {
  POSTED           // effective — has affected stock_on_hand
  REVERSED         // counter-movement was issued
}

model StockMovement {
  id            BigInt          @id @default(autoincrement())
  type          MovementType
  status        MovementStatus  @default(POSTED)
  occurredAt    DateTime        @default(now()) @map("occurred_at")
  itemId        String          @map("item_id")
  item          Item            @relation(fields: [itemId], references: [id])
  branchId      String          @map("branch_id")
  branch        Branch          @relation(fields: [branchId], references: [id])
  lotId         String?         @map("lot_id")
  lot           Lot?            @relation(fields: [lotId], references: [id])
  qtyDelta      Decimal         @db.Decimal(18, 4) @map("qty_delta")     // signed: +receipt, -issue
  unitCost      Decimal         @db.Decimal(18, 4) @map("unit_cost")
  totalCost     Decimal         @db.Decimal(18, 4) @map("total_cost")    // qtyDelta * unitCost (signed)

  // Source document — exactly one of these is non-null
  goodsReceiptId  String?       @map("goods_receipt_id")
  goodsReceipt    GoodsReceipt? @relation(fields: [goodsReceiptId], references: [id])
  stockIssueId    String?       @map("stock_issue_id")
  stockIssue      StockIssue?   @relation(fields: [stockIssueId], references: [id])
  transferId      String?       @map("transfer_id")
  transfer        Transfer?     @relation(fields: [transferId], references: [id])
  adjustmentId    String?       @map("adjustment_id")
  adjustment      Adjustment?   @relation(fields: [adjustmentId], references: [id])

  reversalOfId    BigInt?       @map("reversal_of_id")
  reversalOf      StockMovement? @relation("MovementReversal", fields: [reversalOfId], references: [id])
  reversedBy      StockMovement[] @relation("MovementReversal")

  notes           String?       @db.Text
  createdById     String        @map("created_by_id")
  createdBy       User          @relation("MovementCreatedBy", fields: [createdById], references: [id])
  createdAt       DateTime      @default(now()) @map("created_at")

  @@index([itemId, branchId, occurredAt])
  @@index([branchId, occurredAt])
  @@index([occurredAt])
  @@map("stock_movements")
}

// ============================================================================
// SOURCE DOCUMENTS
// ============================================================================

enum DocumentStatus {
  DRAFT
  PENDING_APPROVAL
  POSTED
  CANCELLED
  REJECTED
}

model Supplier {
  id          String    @id @default(cuid())
  code        String    @unique
  name        String
  contactName String?   @map("contact_name")
  phone       String?
  email       String?
  address     String?   @db.Text
  taxId       String?   @map("tax_id")
  isActive    Boolean   @default(true) @map("is_active")
  deletedAt   DateTime? @map("deleted_at")
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  goodsReceipts  GoodsReceipt[]
  lots           Lot[]

  @@map("suppliers")
}

model GoodsReceipt {
  id              String          @id @default(cuid())
  docNumber       String          @unique @map("doc_number")             // GR-2026-0001
  status          DocumentStatus  @default(POSTED)
  branchId        String          @map("branch_id")
  branch          Branch          @relation(fields: [branchId], references: [id])
  supplierId      String          @map("supplier_id")
  supplier        Supplier        @relation(fields: [supplierId], references: [id])
  poReference     String?         @map("po_reference")
  invoiceNumber   String?         @map("invoice_number")
  invoiceAmount   Decimal?        @db.Decimal(18, 2) @map("invoice_amount")
  isVatIncluded   Boolean         @default(true) @map("is_vat_included")
  vatRate         Decimal         @default(7) @db.Decimal(5, 2) @map("vat_rate")
  receivedDate    DateTime        @map("received_date") @db.Date
  notes           String?         @db.Text
  createdById     String          @map("created_by_id")
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  lines     GoodsReceiptLine[]
  movements StockMovement[]

  @@index([branchId, receivedDate])
  @@map("goods_receipts")
}

model GoodsReceiptLine {
  id              String        @id @default(cuid())
  receiptId       String        @map("receipt_id")
  receipt         GoodsReceipt  @relation(fields: [receiptId], references: [id], onDelete: Cascade)
  itemId          String        @map("item_id")
  lotNumber       String        @map("lot_number")
  manufactureDate DateTime?     @map("manufacture_date") @db.Date
  expiryDate      DateTime      @map("expiry_date") @db.Date
  qty             Decimal       @db.Decimal(18, 4)
  unitCost        Decimal       @db.Decimal(18, 4) @map("unit_cost")
  lineTotal       Decimal       @db.Decimal(18, 4) @map("line_total")
  notes           String?       @db.Text

  @@index([receiptId])
  @@map("goods_receipt_lines")
}

enum IssueReason {
  USED_IN_TREATMENT
  DAMAGED
  EXPIRED
  SAMPLE
  INTERNAL_USE
  OTHER
}

model StockIssue {
  id              String          @id @default(cuid())
  docNumber       String          @unique @map("doc_number")             // SI-2026-0001
  status          DocumentStatus  @default(POSTED)
  branchId        String          @map("branch_id")
  branch          Branch          @relation(fields: [branchId], references: [id])
  reason          IssueReason
  reference       String?                                                 // free-text: case number, patient ref (anonymized)
  occurredAt      DateTime        @default(now()) @map("occurred_at")
  notes           String?         @db.Text
  totalValue      Decimal         @default(0) @db.Decimal(18, 4) @map("total_value")
  createdById     String          @map("created_by_id")
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  lines        StockIssueLine[]
  movements    StockMovement[]
  approval     Approval?

  @@index([branchId, occurredAt])
  @@map("stock_issues")
}

model StockIssueLine {
  id          String      @id @default(cuid())
  issueId     String      @map("issue_id")
  issue       StockIssue  @relation(fields: [issueId], references: [id], onDelete: Cascade)
  itemId      String      @map("item_id")
  lotId       String?     @map("lot_id")
  qty         Decimal     @db.Decimal(18, 4)
  unitCost    Decimal     @db.Decimal(18, 4) @map("unit_cost")
  lineTotal   Decimal     @db.Decimal(18, 4) @map("line_total")
  fefoOverridden  Boolean @default(false) @map("fefo_overridden")
  overrideReason  String? @db.Text @map("override_reason")

  @@index([issueId])
  @@map("stock_issue_lines")
}

enum TransferStatus {
  DRAFT             // creating
  IN_TRANSIT        // sender posted, awaiting receive
  COMPLETED         // receiver confirmed
  DISCREPANCY       // received qty != sent qty, awaiting resolution
  CANCELLED
}

model Transfer {
  id                String          @id @default(cuid())
  docNumber         String          @unique @map("doc_number")           // TR-2026-0001
  status            TransferStatus  @default(DRAFT)
  sourceBranchId    String          @map("source_branch_id")
  sourceBranch      Branch          @relation("TransferSource", fields: [sourceBranchId], references: [id])
  destBranchId      String          @map("dest_branch_id")
  destBranch        Branch          @relation("TransferDestination", fields: [destBranchId], references: [id])
  shippedAt         DateTime?       @map("shipped_at")
  receivedAt        DateTime?       @map("received_at")
  notes             String?         @db.Text
  createdById       String          @map("created_by_id")
  shippedById       String?         @map("shipped_by_id")
  receivedById      String?         @map("received_by_id")
  createdAt         DateTime        @default(now()) @map("created_at")
  updatedAt         DateTime        @updatedAt @map("updated_at")

  lines     TransferLine[]
  movements StockMovement[]

  @@index([sourceBranchId, status])
  @@index([destBranchId, status])
  @@map("transfers")
}

model TransferLine {
  id              String     @id @default(cuid())
  transferId      String     @map("transfer_id")
  transfer        Transfer   @relation(fields: [transferId], references: [id], onDelete: Cascade)
  itemId          String     @map("item_id")
  lotId           String?    @map("lot_id")
  qtySent         Decimal    @db.Decimal(18, 4) @map("qty_sent")
  qtyReceived     Decimal?   @db.Decimal(18, 4) @map("qty_received")
  unitCost        Decimal    @db.Decimal(18, 4) @map("unit_cost")
  discrepancyNote String?    @db.Text @map("discrepancy_note")

  @@index([transferId])
  @@map("transfer_lines")
}

enum AdjustmentReason {
  COUNT_VARIANCE
  DAMAGE
  EXPIRED_WRITE_OFF
  THEFT_LOSS
  SYSTEM_CORRECTION
  OTHER
}

model Adjustment {
  id              String            @id @default(cuid())
  docNumber       String            @unique @map("doc_number")           // ADJ-2026-0001
  status          DocumentStatus    @default(DRAFT)
  branchId        String            @map("branch_id")
  branch          Branch            @relation(fields: [branchId], references: [id])
  reason          AdjustmentReason
  countSessionId  String?           @map("count_session_id")
  countSession    CountSession?     @relation(fields: [countSessionId], references: [id])
  occurredAt      DateTime          @default(now()) @map("occurred_at")
  notes           String?           @db.Text
  createdById     String            @map("created_by_id")
  createdAt       DateTime          @default(now()) @map("created_at")
  updatedAt       DateTime          @updatedAt @map("updated_at")

  lines      AdjustmentLine[]
  movements  StockMovement[]
  approval   Approval?

  @@index([branchId, occurredAt])
  @@map("adjustments")
}

model AdjustmentLine {
  id              String      @id @default(cuid())
  adjustmentId    String      @map("adjustment_id")
  adjustment      Adjustment  @relation(fields: [adjustmentId], references: [id], onDelete: Cascade)
  itemId          String      @map("item_id")
  lotId           String?     @map("lot_id")
  qtyDelta        Decimal     @db.Decimal(18, 4) @map("qty_delta")        // signed
  unitCost        Decimal     @db.Decimal(18, 4) @map("unit_cost")
  lineTotal       Decimal     @db.Decimal(18, 4) @map("line_total")

  @@index([adjustmentId])
  @@map("adjustment_lines")
}

// ============================================================================
// COUNT
// ============================================================================

enum CountType {
  FULL
  CYCLE
  SPOT
}

enum CountStatus {
  DRAFT
  IN_PROGRESS
  PENDING_APPROVAL
  COMPLETED
  CANCELLED
}

model CountSession {
  id              String        @id @default(cuid())
  docNumber       String        @unique @map("doc_number")               // CNT-2026-0001
  type            CountType
  status          CountStatus   @default(DRAFT)
  branchId        String        @map("branch_id")
  branch          Branch        @relation(fields: [branchId], references: [id])
  zoneFilter      String?       @map("zone_filter")                       // optional zone scope
  categoryFilter  String?       @map("category_filter")                   // optional category scope
  isBlind         Boolean       @default(true) @map("is_blind")
  scheduledAt     DateTime?     @map("scheduled_at")
  startedAt       DateTime?     @map("started_at")
  completedAt     DateTime?     @map("completed_at")
  notes           String?       @db.Text
  createdById     String        @map("created_by_id")
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @updatedAt @map("updated_at")

  lines        CountLine[]
  adjustments  Adjustment[]
  approval     Approval?

  @@index([branchId, status])
  @@map("count_sessions")
}

model CountLine {
  id              String        @id @default(cuid())
  sessionId       String        @map("session_id")
  session         CountSession  @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  itemId          String        @map("item_id")
  lotId           String?       @map("lot_id")
  systemQty       Decimal       @db.Decimal(18, 4) @map("system_qty")     // snapshot at session start
  countedQty      Decimal?      @db.Decimal(18, 4) @map("counted_qty")
  recountedQty    Decimal?      @db.Decimal(18, 4) @map("recounted_qty")
  varianceQty     Decimal?      @db.Decimal(18, 4) @map("variance_qty")
  varianceValue   Decimal?      @db.Decimal(18, 4) @map("variance_value")
  needsRecount    Boolean       @default(false) @map("needs_recount")
  countedById     String?       @map("counted_by_id")
  countedAt       DateTime?     @map("counted_at")
  notes           String?       @db.Text

  @@index([sessionId])
  @@map("count_lines")
}

// ============================================================================
// APPROVAL — generic workflow
// ============================================================================

enum ApprovalStatus {
  PENDING
  APPROVED
  REJECTED
}

enum ApprovalSubjectType {
  STOCK_ISSUE
  ADJUSTMENT
  COUNT_SESSION
  TRANSFER_DISCREPANCY
}

model Approval {
  id              String              @id @default(cuid())
  subjectType     ApprovalSubjectType @map("subject_type")
  // Polymorphic subject — only one of these is set
  stockIssueId    String?             @unique @map("stock_issue_id")
  stockIssue      StockIssue?         @relation(fields: [stockIssueId], references: [id])
  adjustmentId   String?             @unique @map("adjustment_id")
  adjustment     Adjustment?         @relation(fields: [adjustmentId], references: [id])
  countSessionId String?             @unique @map("count_session_id")
  countSession   CountSession?       @relation(fields: [countSessionId], references: [id])

  status          ApprovalStatus      @default(PENDING)
  requestedById   String              @map("requested_by_id")
  requestedBy     User                @relation("ApprovalRequestedBy", fields: [requestedById], references: [id])
  requestReason   String?             @db.Text @map("request_reason")
  approvedById    String?             @map("approved_by_id")
  approvedBy      User?               @relation("ApprovalApprovedBy", fields: [approvedById], references: [id])
  decidedAt       DateTime?           @map("decided_at")
  decisionNote    String?             @db.Text @map("decision_note")
  createdAt       DateTime            @default(now()) @map("created_at")
  updatedAt       DateTime            @updatedAt @map("updated_at")

  @@index([status, subjectType])
  @@map("approvals")
}

// ============================================================================
// REPLENISHMENT
// ============================================================================

enum ReorderStrategy {
  MIN_MAX
  REORDER_POINT
}

model ReorderRule {
  id              String          @id @default(cuid())
  itemId          String          @map("item_id")
  item            Item            @relation(fields: [itemId], references: [id])
  branchId        String          @map("branch_id")
  branch          Branch          @relation(fields: [branchId], references: [id])
  strategy        ReorderStrategy @default(MIN_MAX)
  minLevel        Decimal         @db.Decimal(18, 4) @map("min_level")
  maxLevel        Decimal         @db.Decimal(18, 4) @map("max_level")
  reorderPoint    Decimal         @db.Decimal(18, 4) @map("reorder_point")
  safetyStock     Decimal         @db.Decimal(18, 4) @map("safety_stock")
  leadTimeDays    Int             @default(7) @map("lead_time_days")
  isActive        Boolean         @default(true) @map("is_active")
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  @@unique([itemId, branchId])
  @@map("reorder_rules")
}

// ============================================================================
// RECALL
// ============================================================================

enum RecallStatus {
  INVESTIGATING
  ACTIVE
  RESOLVED
  CANCELLED
}

model Recall {
  id              String        @id @default(cuid())
  docNumber       String        @unique @map("doc_number")               // RCL-2026-0001
  status          RecallStatus  @default(INVESTIGATING)
  initiatedAt     DateTime      @default(now()) @map("initiated_at")
  resolvedAt      DateTime?     @map("resolved_at")
  reason          String        @db.Text
  source          String                                                  // "supplier" | "internal" | "regulator"
  affectedItemId  String        @map("affected_item_id")
  affectedLotNumbers String     @db.Text @map("affected_lot_numbers")     // comma-separated
  createdById     String        @map("created_by_id")
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @updatedAt @map("updated_at")

  traces          RecallTrace[]

  @@map("recalls")
}

model RecallTrace {
  id          String    @id @default(cuid())
  recallId    String    @map("recall_id")
  recall      Recall    @relation(fields: [recallId], references: [id], onDelete: Cascade)
  lotId       String    @map("lot_id")
  lot         Lot       @relation(fields: [lotId], references: [id])
  branchId    String    @map("branch_id")
  qtyAffected Decimal   @db.Decimal(18, 4) @map("qty_affected")
  qtyHeld     Decimal   @default(0) @db.Decimal(18, 4) @map("qty_held")
  qtyConsumed Decimal   @default(0) @db.Decimal(18, 4) @map("qty_consumed")
  notes       String?   @db.Text
  createdAt   DateTime  @default(now()) @map("created_at")

  @@index([recallId])
  @@index([lotId])
  @@map("recall_traces")
}
```

## Notes on Modeling Choices

### Why a separate `StockOnHand` instead of computing from movements?

Performance. With 147+ items × 4 branches × multiple lots, computing balance from `SUM(qty_delta)` on every page load is expensive. `StockOnHand` is a maintained projection updated inside the same transaction as the movement. The movement ledger remains the source of truth — `StockOnHand` can be rebuilt from movements.

### Why `BigInt` for `StockMovement.id`?

Movements are append-only and high-volume. `cuid` works but `bigint autoincrement` gives natural ordering, smaller indexes, and is friendlier for ledger pagination. Cost: must serialize as string in JSON.

### Why `version` on `StockOnHand`?

Optimistic locking. Two concurrent issues from the same balance race: both read qty=10, both deduct 5, naive write leaves qty=5 (should be 0). With `version`, the second write fails its `WHERE version = X` clause and the service retries.

For high-write paths (cashier-grade traffic) we'd switch to `SELECT ... FOR UPDATE` pessimistic locking. Both are documented in `02-business-rules.md`.

### Why is `Approval` polymorphic with multiple nullable FKs?

Three subject types share the same workflow (PENDING → APPROVED|REJECTED) but have different parent entities. Alternatives: separate `*Approval` tables (duplication), single `subject_id String + subject_type` (loses FK integrity). The chosen pattern keeps FK integrity at the cost of N nullable columns. With only 3-4 subjects, this is acceptable.

### Why store `unitCost` on every movement line?

So the movement ledger is self-describing. When auditing "what was the cost when this issue posted?", we don't need to time-travel through average cost calculations. The cost is frozen on the line.

### Why `lastCost` on Item but `averageCost` on StockOnHand?

`averageCost` is **per-branch weighted average** — the live valuation cost. `lastCost` on Item is the most recent received cost across the company — useful for displaying "indicative cost" on the item master and for new branches that have no history yet.

## Indexes — Critical Queries Supported

| Query | Index used |
|-------|-----------|
| Stock on hand for branch | `stock_on_hand(branch_id, item_id)` |
| Item movement history | `stock_movements(item_id, branch_id, occurred_at)` |
| Lots expiring soon | `lots(expiry_date)` |
| Branch movement feed | `stock_movements(branch_id, occurred_at)` |
| Pending approvals | `approvals(status, subject_type)` |
| Active transfers in/out of branch | `transfers(source_branch_id, status)` + `transfers(dest_branch_id, status)` |

## Related

- Business rules that operate on this model: `02-business-rules.md`
- Permissions on these entities: `03-permissions.md`
- Seed data shape: `08-seed-data.md`
