import {
  PrismaClient,
  BranchType,
  UserRole,
  TrackingMode,
  UomType,
  LotStatus,
  MovementType,
  DocumentStatus,
  IssueReason,
  TransferStatus,
  CountType,
  CountStatus,
  AdjustmentReason,
  ApprovalStatus,
  ApprovalSubjectType,
  RecallStatus,
  ReorderStrategy,
} from '@prisma/client'
import { Prisma } from '@prisma/client'
import { addDays, subDays, subWeeks } from 'date-fns'

const prisma = new PrismaClient()

const NOW = new Date('2026-05-06T07:00:00Z') // 14:00 Bangkok

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function d(v: number | string): Prisma.Decimal {
  return new Prisma.Decimal(v)
}

function daysFromNow(n: number): Date {
  return addDays(NOW, n)
}

function daysAgo(n: number): Date {
  return subDays(NOW, n)
}

async function truncateAll() {
  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0')
  const tables = [
    'recall_traces', 'recalls',
    'approvals',
    'count_lines', 'count_sessions',
    'adjustment_lines', 'adjustments',
    'transfer_lines', 'transfers',
    'stock_issue_lines', 'stock_issues',
    'goods_receipt_lines', 'goods_receipts',
    'stock_movements',
    'stock_on_hand',
    'reorder_rules',
    'lots',
    'items', 'item_categories',
    'suppliers',
    'zones', 'users',
    'branches',
  ]
  for (const t of tables) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${t}\``)
  }
  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1')
}

// Post a movement and update StockOnHand — seed-local version of postMovement
async function postMovement(args: {
  type: MovementType
  itemId: string
  branchId: string
  lotId: string | null
  qtyDelta: Prisma.Decimal
  unitCost: Prisma.Decimal
  occurredAt: Date
  createdById: string
  goodsReceiptId?: string
  stockIssueId?: string
  transferId?: string
  adjustmentId?: string
  notes?: string
}) {
  const { type, itemId, branchId, lotId, qtyDelta, unitCost, occurredAt, createdById } = args
  const totalCost = qtyDelta.times(unitCost)

  await prisma.stockMovement.create({
    data: {
      type,
      itemId,
      branchId,
      lotId,
      qtyDelta,
      unitCost,
      totalCost,
      occurredAt,
      createdById,
      goodsReceiptId: args.goodsReceiptId,
      stockIssueId: args.stockIssueId,
      transferId: args.transferId,
      adjustmentId: args.adjustmentId,
      notes: args.notes,
    },
  })

  const existing = await prisma.stockOnHand.findFirst({
    where: { itemId, branchId, lotId: lotId ?? undefined },
  })

  if (existing) {
    const newQty = existing.qtyOnHand.plus(qtyDelta)
    let newAvgCost = existing.averageCost
    if (qtyDelta.greaterThan(0)) {
      const totalPrev = existing.qtyOnHand.times(existing.averageCost)
      const totalNew = qtyDelta.times(unitCost)
      const combinedQty = existing.qtyOnHand.plus(qtyDelta)
      newAvgCost = combinedQty.greaterThan(0)
        ? totalPrev.plus(totalNew).div(combinedQty)
        : d(0)
    }
    await prisma.stockOnHand.update({
      where: { id: existing.id },
      data: { qtyOnHand: newQty, averageCost: newAvgCost, version: { increment: 1 } },
    })
  } else {
    await prisma.stockOnHand.create({
      data: {
        itemId,
        branchId,
        lotId: lotId ?? undefined,
        qtyOnHand: qtyDelta,
        averageCost: qtyDelta.greaterThan(0) ? unitCost : d(0),
      },
    })
  }
}

// ---------------------------------------------------------------------------
// Master data
// ---------------------------------------------------------------------------

async function seedBranches() {
  await prisma.branch.createMany({
    data: [
      { code: 'CWH', name: 'Central Warehouse', type: BranchType.CENTRAL_WAREHOUSE },
      { code: 'CTL', name: 'Branch — Central', type: BranchType.CLINIC_BRANCH },
      { code: 'TLR', name: 'Branch — Thonglor', type: BranchType.CLINIC_BRANCH },
      { code: 'ASK', name: 'Branch — Asoke', type: BranchType.CLINIC_BRANCH },
    ],
  })
  const branches = await prisma.branch.findMany()
  return Object.fromEntries(branches.map((b) => [b.code, b.id])) as Record<string, string>
}

async function seedZones(branchIds: Record<string, string>) {
  const zones: { branchId: string; code: string; name: string; isColdChain?: boolean; isQuarantine?: boolean }[] = []
  for (const [code, branchId] of Object.entries(branchIds)) {
    zones.push(
      { branchId, code: 'MAIN', name: 'Main storage' },
      { branchId, code: 'COLD', name: 'Cold storage 2-8°C', isColdChain: true },
      { branchId, code: 'QUAR', name: 'Quarantine', isQuarantine: true },
    )
    if (code === 'CWH') {
      zones.push(
        { branchId, code: 'RECV', name: 'Receiving area' },
        { branchId, code: 'STAGE', name: 'Staging for transfers' },
      )
    }
  }
  await prisma.zone.createMany({ data: zones })
}

async function seedCategories() {
  await prisma.itemCategory.createMany({
    data: [
      { code: 'BTX', name: 'Botulinum Toxin' },
      { code: 'FIL', name: 'Dermal Filler' },
      { code: 'SKB', name: 'Skinbooster' },
      { code: 'TPC', name: 'Topical' },
      { code: 'CSM', name: 'Consumable' },
      { code: 'EQP', name: 'Equipment' },
      { code: 'SKR', name: 'Skincare' },
    ],
  })
  const cats = await prisma.itemCategory.findMany()
  return Object.fromEntries(cats.map((c) => [c.code, c.id])) as Record<string, string>
}

async function seedSuppliers() {
  await prisma.supplier.createMany({
    data: [
      { code: 'ALG-TH', name: 'Allergan Thailand', contactName: 'Khun Marisa', phone: '02-555-0101' },
      { code: 'GLD-TH', name: 'Galderma Thailand', contactName: 'Khun Pongsak', phone: '02-555-0102' },
      { code: 'MRZ-TH', name: 'Merz Pharma TH', contactName: 'Khun Wirat', phone: '02-555-0103' },
      { code: 'IPL-AS', name: 'IBSA Asia', contactName: 'Khun Suchart', phone: '02-555-0104' },
      { code: 'MED-AS', name: 'Mediplast Asia', contactName: 'Khun Anong', phone: '02-555-0105' },
      { code: 'LGC-KR', name: 'LG Chem Korea', contactName: 'Khun Jiyoung', phone: '02-555-0106' },
    ],
  })
  const suppliers = await prisma.supplier.findMany()
  return Object.fromEntries(suppliers.map((s) => [s.code, s.id])) as Record<string, string>
}

async function seedUsers(branchIds: Record<string, string>) {
  await prisma.user.createMany({
    data: [
      { email: 'manager@wind.local', fullName: 'Dr. Suparat M.', role: UserRole.BRANCH_MANAGER, branchId: branchIds['CTL'] },
      { email: 'officer.cwh@wind.local', fullName: 'Apinya K.', role: UserRole.STOCK_OFFICER, branchId: branchIds['CWH'] },
      { email: 'officer.ctl@wind.local', fullName: 'Niran C.', role: UserRole.STOCK_OFFICER, branchId: branchIds['CTL'] },
      { email: 'officer.tlr@wind.local', fullName: 'Somchai P.', role: UserRole.STOCK_OFFICER, branchId: branchIds['TLR'] },
      { email: 'officer.ask@wind.local', fullName: 'Wanida S.', role: UserRole.STOCK_OFFICER, branchId: branchIds['ASK'] },
    ],
  })
  const users = await prisma.user.findMany()
  return Object.fromEntries(users.map((u) => [u.email.split('@')[0], u.id])) as Record<string, string>
}

async function seedItems(catIds: Record<string, string>, supplierIds: Record<string, string>) {
  await prisma.item.createMany({
    data: [
      // BTX
      { sku: 'BTX-100U', name: 'Botox 100u', brand: 'Allergan', categoryId: catIds['BTX'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isColdChain: true, isControlled: true, baseUom: UomType.VIAL, lastCost: d(8500) },
      { sku: 'DYS-500U', name: 'Dysport 500u', brand: 'Galderma', categoryId: catIds['BTX'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isColdChain: true, isControlled: true, baseUom: UomType.VIAL, lastCost: d(9200) },
      { sku: 'XEO-100U', name: 'Xeomin 100u', brand: 'Merz', categoryId: catIds['BTX'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isColdChain: true, isControlled: true, baseUom: UomType.VIAL, lastCost: d(7800) },
      // FIL
      { sku: 'JUV-VOL', name: 'Juvederm Voluma 1ml', brand: 'Allergan', categoryId: catIds['FIL'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.SYRINGE, lastCost: d(6200) },
      { sku: 'JUV-VLR', name: 'Juvederm Volure 1ml', brand: 'Allergan', categoryId: catIds['FIL'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.SYRINGE, lastCost: d(5800) },
      { sku: 'RST-LYFT', name: 'Restylane Lyft 1ml', brand: 'Galderma', categoryId: catIds['FIL'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.SYRINGE, lastCost: d(5500) },
      { sku: 'RST-VOL', name: 'Restylane Volyme 1ml', brand: 'Galderma', categoryId: catIds['FIL'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.SYRINGE, lastCost: d(5400) },
      { sku: 'BLT-BAL', name: 'Belotero Balance 1ml', brand: 'Merz', categoryId: catIds['FIL'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.SYRINGE, lastCost: d(4800) },
      // SKB
      { sku: 'PRF-2ML', name: 'Profhilo 2ml', brand: 'IBSA', categoryId: catIds['SKB'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isColdChain: true, baseUom: UomType.SYRINGE, lastCost: d(4500) },
      { sku: 'RJN-HEAL', name: 'Rejuran Healer 2ml', brand: 'LG Chem', categoryId: catIds['SKB'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isColdChain: true, baseUom: UomType.VIAL, lastCost: d(3800) },
      { sku: 'RJN-IS', name: 'Rejuran I 1ml', brand: 'LG Chem', categoryId: catIds['SKB'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isColdChain: true, baseUom: UomType.SYRINGE, lastCost: d(3200) },
      { sku: 'RST-VITAL', name: 'Restylane Vital 1ml', brand: 'Galderma', categoryId: catIds['SKB'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.SYRINGE, lastCost: d(3000) },
      // TPC
      { sku: 'HQ-4PCT', name: 'Hydroquinone 4% cream 30g', categoryId: catIds['TPC'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isControlled: true, baseUom: UomType.BOTTLE, lastCost: d(850) },
      { sku: 'TRT-005', name: 'Tretinoin 0.05% cream 20g', categoryId: catIds['TPC'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isControlled: true, baseUom: UomType.BOTTLE, lastCost: d(1200) },
      { sku: 'VTC-SER', name: 'Vitamin C serum 30ml', categoryId: catIds['TPC'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.BOTTLE, lastCost: d(950) },
      { sku: 'LDC-CRM', name: 'Lidocaine 5% topical cream 30g', categoryId: catIds['TPC'], trackingMode: TrackingMode.LOT_AND_EXPIRY, isControlled: true, baseUom: UomType.BOTTLE, lastCost: d(380) },
      { sku: 'CHX-SOL', name: 'Chlorhexidine 0.5% solution 100ml', categoryId: catIds['TPC'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.BOTTLE, lastCost: d(220) },
      // CSM
      { sku: 'NDL-30G', name: 'Needle 30G ½"', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(4) },
      { sku: 'NDL-32G', name: 'Needle 32G ½"', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(5) },
      { sku: 'NDL-25G', name: 'Needle 25G 1"', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(6) },
      { sku: 'SYR-1ML', name: 'Syringe 1ml', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(7) },
      { sku: 'SYR-3ML', name: 'Syringe 3ml', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(9) },
      { sku: 'GAU-4X4', name: 'Gauze 4x4"', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(2) },
      { sku: 'ALC-PAD', name: 'Alcohol pad', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(1) },
      { sku: 'GLV-NTR-M', name: 'Nitrile glove M (box of 100)', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.BOX, lastCost: d(280) },
      { sku: 'GLV-NTR-L', name: 'Nitrile glove L (box of 100)', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.BOX, lastCost: d(280) },
      { sku: 'MAS-N95', name: 'Mask N95', categoryId: catIds['CSM'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(25) },
      // EQP
      { sku: 'CAN-25G-50', name: 'Cannula 25G × 50mm', categoryId: catIds['EQP'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(180) },
      { sku: 'CAN-22G-70', name: 'Cannula 22G × 70mm', categoryId: catIds['EQP'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(220) },
      { sku: 'MRK-PEN', name: 'Marker pen (skin-safe)', categoryId: catIds['EQP'], trackingMode: TrackingMode.NONE, baseUom: UomType.PIECE, lastCost: d(35) },
      // SKR
      { sku: 'SCR-SPF50', name: 'Sunscreen SPF50+ 50ml', brand: 'WIND', categoryId: catIds['SKR'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.BOTTLE, lastCost: d(480) },
      { sku: 'SCR-MOIST', name: 'Hydrating moisturizer 50ml', brand: 'WIND', categoryId: catIds['SKR'], trackingMode: TrackingMode.LOT_AND_EXPIRY, baseUom: UomType.BOTTLE, lastCost: d(520) },
    ],
  })
  const items = await prisma.item.findMany()
  return Object.fromEntries(items.map((i) => [i.sku, i.id])) as Record<string, string>
}

async function seedReorderRules(
  itemIds: Record<string, string>,
  branchIds: Record<string, string>,
  catIds: Record<string, string>,
) {
  const skuToCat: Record<string, string> = {
    'BTX-100U': 'BTX', 'DYS-500U': 'BTX', 'XEO-100U': 'BTX',
    'JUV-VOL': 'FIL', 'JUV-VLR': 'FIL', 'RST-LYFT': 'FIL', 'RST-VOL': 'FIL', 'BLT-BAL': 'FIL',
    'PRF-2ML': 'SKB', 'RJN-HEAL': 'SKB', 'RJN-IS': 'SKB', 'RST-VITAL': 'SKB',
    'HQ-4PCT': 'TPC', 'TRT-005': 'TPC', 'VTC-SER': 'TPC', 'LDC-CRM': 'TPC', 'CHX-SOL': 'TPC',
    'NDL-30G': 'CSM', 'NDL-32G': 'CSM', 'NDL-25G': 'CSM', 'SYR-1ML': 'CSM', 'SYR-3ML': 'CSM',
    'GAU-4X4': 'CSM', 'ALC-PAD': 'CSM', 'GLV-NTR-M': 'CSM', 'GLV-NTR-L': 'CSM', 'MAS-N95': 'CSM',
    'CAN-25G-50': 'EQP', 'CAN-22G-70': 'EQP', 'MRK-PEN': 'EQP',
    'SCR-SPF50': 'SKR', 'SCR-MOIST': 'SKR',
  }

  const catRules: Record<string, { minLevel: number; maxLevel: number; reorderPoint: number; safetyStock: number; leadTimeDays: number }> = {
    BTX: { minLevel: 3, maxLevel: 15, reorderPoint: 5, safetyStock: 2, leadTimeDays: 14 },
    FIL: { minLevel: 5, maxLevel: 25, reorderPoint: 8, safetyStock: 3, leadTimeDays: 10 },
    SKB: { minLevel: 4, maxLevel: 20, reorderPoint: 6, safetyStock: 2, leadTimeDays: 14 },
    TPC: { minLevel: 10, maxLevel: 50, reorderPoint: 15, safetyStock: 5, leadTimeDays: 7 },
    CSM: { minLevel: 200, maxLevel: 1500, reorderPoint: 500, safetyStock: 100, leadTimeDays: 7 },
    EQP: { minLevel: 20, maxLevel: 100, reorderPoint: 30, safetyStock: 10, leadTimeDays: 14 },
    SKR: { minLevel: 10, maxLevel: 40, reorderPoint: 15, safetyStock: 5, leadTimeDays: 14 },
  }

  const rules = []
  for (const [sku, itemId] of Object.entries(itemIds)) {
    const cat = skuToCat[sku]
    if (!cat) continue
    const base = catRules[cat]
    if (!base) continue
    for (const [branchCode, branchId] of Object.entries(branchIds)) {
      const mult = branchCode === 'CWH' ? 3 : 1
      rules.push({
        itemId,
        branchId,
        strategy: ReorderStrategy.MIN_MAX,
        minLevel: d(base.minLevel * mult),
        maxLevel: d(base.maxLevel * mult),
        reorderPoint: d(base.reorderPoint * mult),
        safetyStock: d(base.safetyStock * mult),
        leadTimeDays: base.leadTimeDays,
      })
    }
  }
  await prisma.reorderRule.createMany({ data: rules })
}

// ---------------------------------------------------------------------------
// Lots
// ---------------------------------------------------------------------------

async function seedLots(itemIds: Record<string, string>, supplierIds: Record<string, string>) {
  await prisma.lot.createMany({
    data: [
      // BTX-100U
      { itemId: itemIds['BTX-100U'], lotNumber: 'BT26041A', manufactureDate: new Date('2026-04-12'), expiryDate: new Date('2027-04-12'), receivedCost: d(8500), supplierId: supplierIds['ALG-TH'] },
      { itemId: itemIds['BTX-100U'], lotNumber: 'BT25092',  manufactureDate: new Date('2025-09-15'), expiryDate: new Date('2026-05-13'), receivedCost: d(8300), supplierId: supplierIds['ALG-TH'] },
      { itemId: itemIds['BTX-100U'], lotNumber: 'BT26041B', manufactureDate: new Date('2026-04-12'), expiryDate: new Date('2027-04-12'), receivedCost: d(8500), supplierId: supplierIds['ALG-TH'] },
      { itemId: itemIds['BTX-100U'], lotNumber: 'BT26041C', manufactureDate: new Date('2026-04-12'), expiryDate: new Date('2027-04-12'), receivedCost: d(8500), supplierId: supplierIds['ALG-TH'] },
      // DYS-500U
      { itemId: itemIds['DYS-500U'], lotNumber: 'DY26020', manufactureDate: new Date('2026-02-15'), expiryDate: new Date('2027-02-15'), receivedCost: d(9200), supplierId: supplierIds['GLD-TH'] },
      { itemId: itemIds['DYS-500U'], lotNumber: 'DY24017', manufactureDate: new Date('2024-01-20'), expiryDate: new Date('2025-06-20'), receivedCost: d(8800), supplierId: supplierIds['GLD-TH'], status: LotStatus.RECALLED },
      // XEO-100U
      { itemId: itemIds['XEO-100U'], lotNumber: 'XM26015', manufactureDate: new Date('2026-01-15'), expiryDate: new Date('2027-03-15'), receivedCost: d(7800), supplierId: supplierIds['MRZ-TH'] },
      // JUV-VOL
      { itemId: itemIds['JUV-VOL'], lotNumber: 'JV26032', manufactureDate: new Date('2026-03-08'), expiryDate: new Date('2027-09-08'), receivedCost: d(6200), supplierId: supplierIds['ALG-TH'] },
      { itemId: itemIds['JUV-VOL'], lotNumber: 'JV25118', manufactureDate: new Date('2024-11-08'), expiryDate: new Date('2026-05-22'), receivedCost: d(6000), supplierId: supplierIds['ALG-TH'] },
      // RST-LYFT
      { itemId: itemIds['RST-LYFT'], lotNumber: 'RL26010', manufactureDate: new Date('2026-01-10'), expiryDate: new Date('2027-03-10'), receivedCost: d(5500), supplierId: supplierIds['GLD-TH'] },
      // RST-VOL
      { itemId: itemIds['RST-VOL'], lotNumber: 'RV26015', manufactureDate: new Date('2026-01-15'), expiryDate: new Date('2027-08-15'), receivedCost: d(5400), supplierId: supplierIds['GLD-TH'] },
      // BLT-BAL
      { itemId: itemIds['BLT-BAL'], lotNumber: 'BB26008', manufactureDate: new Date('2026-01-08'), expiryDate: new Date('2027-08-08'), receivedCost: d(4800), supplierId: supplierIds['MRZ-TH'] },
      // PRF-2ML
      { itemId: itemIds['PRF-2ML'], lotNumber: 'PF25081', manufactureDate: new Date('2024-08-01'), expiryDate: NOW, receivedCost: d(4500), supplierId: supplierIds['IPL-AS'], status: LotStatus.EXPIRED },
      { itemId: itemIds['PRF-2ML'], lotNumber: 'PF26021', manufactureDate: new Date('2026-02-20'), expiryDate: new Date('2027-08-20'), receivedCost: d(4500), supplierId: supplierIds['IPL-AS'] },
      // RJN-HEAL
      { itemId: itemIds['RJN-HEAL'], lotNumber: 'RJ26013', manufactureDate: new Date('2026-01-20'), expiryDate: new Date('2026-11-02'), receivedCost: d(3800), supplierId: supplierIds['LGC-KR'] },
      // RJN-IS
      { itemId: itemIds['RJN-IS'], lotNumber: 'RI26009', manufactureDate: new Date('2026-01-09'), expiryDate: new Date('2027-09-09'), receivedCost: d(3200), supplierId: supplierIds['LGC-KR'] },
      // TPC
      { itemId: itemIds['HQ-4PCT'], lotNumber: 'HQ26011', manufactureDate: new Date('2026-01-11'), expiryDate: new Date('2027-05-11'), receivedCost: d(850), supplierId: supplierIds['MED-AS'] },
      { itemId: itemIds['TRT-005'], lotNumber: 'TR26008', manufactureDate: new Date('2026-01-08'), expiryDate: new Date('2027-04-08'), receivedCost: d(1200), supplierId: supplierIds['MED-AS'] },
      { itemId: itemIds['VTC-SER'], lotNumber: 'VC26015', manufactureDate: new Date('2026-01-05'), expiryDate: new Date('2027-01-05'), receivedCost: d(950), supplierId: supplierIds['MED-AS'] },
      { itemId: itemIds['LDC-CRM'], lotNumber: 'LD25099', manufactureDate: new Date('2025-09-20'), expiryDate: new Date('2026-09-20'), receivedCost: d(380), supplierId: supplierIds['MED-AS'] },
      { itemId: itemIds['CHX-SOL'], lotNumber: 'CHX26010', manufactureDate: new Date('2026-01-10'), expiryDate: new Date('2027-06-10'), receivedCost: d(220), supplierId: supplierIds['MED-AS'] },
      // SKR
      { itemId: itemIds['SCR-SPF50'], lotNumber: 'SS26022', manufactureDate: new Date('2026-02-22'), expiryDate: new Date('2028-04-22'), receivedCost: d(480), supplierId: supplierIds['MED-AS'] },
      { itemId: itemIds['SCR-MOIST'], lotNumber: 'SM26021', manufactureDate: new Date('2026-02-21'), expiryDate: new Date('2028-04-21'), receivedCost: d(520), supplierId: supplierIds['MED-AS'] },
    ],
  })
  const lots = await prisma.lot.findMany()
  return Object.fromEntries(lots.map((l) => [l.lotNumber, l.id])) as Record<string, string>
}

// ---------------------------------------------------------------------------
// Stock on hand (receipts + movements for current state)
// ---------------------------------------------------------------------------

async function seedCurrentStock(
  itemIds: Record<string, string>,
  branchIds: Record<string, string>,
  lotIds: Record<string, string>,
  supplierIds: Record<string, string>,
  userIds: Record<string, string>,
) {
  const managerId = userIds['manager']
  const cwhId = branchIds['CWH']
  const ctlId = branchIds['CTL']
  const tlrId = branchIds['TLR']
  const askId = branchIds['ASK']

  // Helper to create receipt + movement + stockOnHand
  async function receipt(branchId: string, itemSku: string, lotNumber: string | null, qty: number, unitCost: number, daysBack: number) {
    const itemId = itemIds[itemSku]
    const lotId = lotNumber ? lotIds[lotNumber] : null
    const grNum = `GR-SEED-${Math.floor(Math.random() * 99999).toString().padStart(5, '0')}`
    const gr = await prisma.goodsReceipt.create({
      data: {
        docNumber: grNum,
        status: DocumentStatus.POSTED,
        branchId,
        supplierId: supplierIds['ALG-TH'],
        receivedDate: daysAgo(daysBack),
        createdById: managerId,
        isVatIncluded: true,
        vatRate: d(7),
        lines: {
          create: {
            itemId,
            lotNumber: lotNumber ?? 'N/A',
            expiryDate: lotNumber ? new Date('2027-12-31') : new Date('2030-12-31'),
            qty: d(qty),
            unitCost: d(unitCost),
            lineTotal: d(qty * unitCost),
          },
        },
      },
    })
    await postMovement({
      type: MovementType.RECEIPT,
      itemId,
      branchId,
      lotId,
      qtyDelta: d(qty),
      unitCost: d(unitCost),
      occurredAt: daysAgo(daysBack),
      createdById: managerId,
      goodsReceiptId: gr.id,
    })
  }

  // ---- CWH ----
  const cwhStock: Array<[string, string | null, number, number]> = [
    ['BTX-100U', 'BT26041A', 30, 8500],
    ['DYS-500U', 'DY26020', 15, 9200],
    ['XEO-100U', 'XM26015', 10, 7800],
    ['JUV-VOL', 'JV26032', 40, 6200],
    ['JUV-VLR', null, 25, 5800],
    ['RST-LYFT', 'RL26010', 20, 5500],
    ['RST-VOL', 'RV26015', 18, 5400],
    ['BLT-BAL', 'BB26008', 22, 4800],
    ['PRF-2ML', 'PF26021', 18, 4500],
    ['RJN-HEAL', 'RJ26013', 25, 3800],
    ['RJN-IS', 'RI26009', 20, 3200],
    ['RST-VITAL', null, 15, 3000],
    ['HQ-4PCT', 'HQ26011', 50, 850],
    ['TRT-005', 'TR26008', 45, 1200],
    ['VTC-SER', 'VC26015', 80, 950],
    ['LDC-CRM', 'LD25099', 60, 380],
    ['CHX-SOL', 'CHX26010', 40, 220],
    ['SCR-SPF50', 'SS26022', 100, 480],
    ['SCR-MOIST', 'SM26021', 80, 520],
    ['NDL-30G', null, 8000, 4],
    ['NDL-32G', null, 5000, 5],
    ['NDL-25G', null, 4000, 6],
    ['SYR-1ML', null, 6000, 7],
    ['SYR-3ML', null, 3000, 9],
    ['GAU-4X4', null, 5000, 2],
    ['ALC-PAD', null, 10000, 1],
    ['GLV-NTR-M', null, 60, 280],
    ['GLV-NTR-L', null, 40, 280],
    ['MAS-N95', null, 1000, 25],
    ['CAN-25G-50', null, 200, 180],
    ['CAN-22G-70', null, 150, 220],
    ['MRK-PEN', null, 80, 35],
  ]
  for (const [sku, lot, qty, cost] of cwhStock) {
    await receipt(cwhId, sku, lot, qty, cost, 30)
  }

  // ---- TLR ----
  await receipt(tlrId, 'BTX-100U', 'BT26041A', 9, 8500, 20)
  await receipt(tlrId, 'BTX-100U', 'BT25092', 3, 8300, 60)
  await receipt(tlrId, 'DYS-500U', 'DY26020', 6, 9200, 20)
  await receipt(tlrId, 'JUV-VOL', 'JV26032', 13, 6200, 20)
  await receipt(tlrId, 'JUV-VOL', 'JV25118', 2, 6000, 45)
  await receipt(tlrId, 'RST-LYFT', 'RL26010', 2, 5500, 20)
  await receipt(tlrId, 'PRF-2ML', 'PF25081', 1, 4500, 80)
  await receipt(tlrId, 'PRF-2ML', 'PF26021', 6, 4500, 20)
  await receipt(tlrId, 'RJN-HEAL', 'RJ26013', 8, 3800, 20)
  await receipt(tlrId, 'VTC-SER', 'VC26015', 22, 950, 20)
  await receipt(tlrId, 'LDC-CRM', 'LD25099', 12, 380, 25)
  await receipt(tlrId, 'NDL-30G', null, 1200, 4, 15)
  await receipt(tlrId, 'SYR-1ML', null, 800, 7, 15)
  await receipt(tlrId, 'CAN-25G-50', null, 45, 180, 15)

  // ---- CTL ----
  await receipt(ctlId, 'BTX-100U', 'BT26041B', 8, 8500, 20)
  await receipt(ctlId, 'DYS-500U', 'DY26020', 4, 9200, 20)
  await receipt(ctlId, 'XEO-100U', 'XM26015', 5, 7800, 20)
  await receipt(ctlId, 'JUV-VOL', 'JV26032', 11, 6200, 20)
  await receipt(ctlId, 'RST-LYFT', 'RL26010', 7, 5500, 20)
  await receipt(ctlId, 'PRF-2ML', 'PF26021', 4, 4500, 20)
  await receipt(ctlId, 'BLT-BAL', 'BB26008', 9, 4800, 20)
  await receipt(ctlId, 'HQ-4PCT', 'HQ26011', 18, 850, 20)
  await receipt(ctlId, 'TRT-005', 'TR26008', 14, 1200, 20)
  await receipt(ctlId, 'SCR-SPF50', 'SS26022', 25, 480, 20)
  await receipt(ctlId, 'NDL-30G', null, 1500, 4, 15)
  await receipt(ctlId, 'SYR-1ML', null, 1000, 7, 15)

  // ---- ASK ----
  await receipt(askId, 'BTX-100U', 'BT26041C', 4, 8500, 20)
  await receipt(askId, 'DYS-500U', 'DY26020', 7, 9200, 20)
  await receipt(askId, 'JUV-VOL', 'JV26032', 9, 6200, 20)
  await receipt(askId, 'RST-VOL', 'RV26015', 6, 5400, 20)
  await receipt(askId, 'PRF-2ML', 'PF26021', 3, 4500, 20)
  await receipt(askId, 'RJN-HEAL', 'RJ26013', 5, 3800, 20)
  await receipt(askId, 'RJN-IS', 'RI26009', 8, 3200, 20)
  await receipt(askId, 'VTC-SER', 'VC26015', 5, 950, 30)
  // VTC-SER at ASK: issue 5 → OUT stock
  const askVtcIssue = await prisma.stockIssue.create({
    data: {
      docNumber: 'SI-SEED-00001',
      status: DocumentStatus.POSTED,
      branchId: askId,
      reason: IssueReason.USED_IN_TREATMENT,
      occurredAt: daysAgo(10),
      totalValue: d(5 * 950),
      createdById: managerId,
    },
  })
  await postMovement({
    type: MovementType.ISSUE,
    itemId: itemIds['VTC-SER'],
    branchId: askId,
    lotId: lotIds['VC26015'],
    qtyDelta: d(-5),
    unitCost: d(950),
    occurredAt: daysAgo(10),
    createdById: managerId,
    stockIssueId: askVtcIssue.id,
  })
  await receipt(askId, 'NDL-30G', null, 350, 4, 20)
  await receipt(askId, 'SYR-1ML', null, 600, 7, 20)
}

// ---------------------------------------------------------------------------
// Demo triggers
// ---------------------------------------------------------------------------

async function seedCurrentStateTriggers(
  itemIds: Record<string, string>,
  branchIds: Record<string, string>,
  lotIds: Record<string, string>,
  supplierIds: Record<string, string>,
  userIds: Record<string, string>,
) {
  const managerId = userIds['manager']
  const officerTlr = userIds['officer']  // tlr officer
  const officerAsk = userIds['officer.ask']
  const tlrId = branchIds['TLR']
  const cwhId = branchIds['CWH']
  const askId = branchIds['ASK']

  // 1. Pending Stock Issue at TLR (฿7,400 — above ฿3,000 threshold)
  const pendingIssue = await prisma.stockIssue.create({
    data: {
      docNumber: 'SI-2026-0001',
      status: DocumentStatus.PENDING_APPROVAL,
      branchId: tlrId,
      reason: IssueReason.USED_IN_TREATMENT,
      reference: 'Case #C26-0512',
      occurredAt: NOW,
      totalValue: d(7400),
      createdById: userIds['officer.tlr'] ?? managerId,
      notes: 'Treatment session — Botox + Juvederm combo',
      lines: {
        create: [
          { itemId: itemIds['BTX-100U'], lotId: lotIds['BT26041A'], qty: d(1), unitCost: d(8500), lineTotal: d(8500) },
        ],
      },
    },
  })
  await prisma.approval.create({
    data: {
      subjectType: ApprovalSubjectType.STOCK_ISSUE,
      stockIssueId: pendingIssue.id,
      status: ApprovalStatus.PENDING,
      requestedById: userIds['officer.tlr'] ?? managerId,
      requestReason: 'Treatment requires approval — over ฿3,000 threshold',
    },
  })

  // 2. Pending Adjustment at ASK — write off expired VTC-SER (already depleted)
  const pendingAdj = await prisma.adjustment.create({
    data: {
      docNumber: 'ADJ-2026-0001',
      status: DocumentStatus.PENDING_APPROVAL,
      branchId: askId,
      reason: AdjustmentReason.EXPIRED_WRITE_OFF,
      occurredAt: NOW,
      notes: 'Vitamin C serum expired — writing off remaining 2 units from old stock',
      createdById: userIds['officer.ask'] ?? managerId,
    },
  })
  await prisma.approval.create({
    data: {
      subjectType: ApprovalSubjectType.ADJUSTMENT,
      adjustmentId: pendingAdj.id,
      status: ApprovalStatus.PENDING,
      requestedById: userIds['officer.ask'] ?? managerId,
      requestReason: 'Expired write-off requires Manager approval',
    },
  })

  // 3. Transfer IN_TRANSIT: CWH → TLR (shipped today, not received)
  const transferInTransit = await prisma.transfer.create({
    data: {
      docNumber: 'TR-2026-0001',
      status: TransferStatus.IN_TRANSIT,
      sourceBranchId: cwhId,
      destBranchId: tlrId,
      shippedAt: NOW,
      notes: 'Regular replenishment — Botox + Profhilo + Needles',
      createdById: managerId,
      shippedById: managerId,
      lines: {
        create: [
          { itemId: itemIds['BTX-100U'], lotId: lotIds['BT26041A'], qtySent: d(5), unitCost: d(8500) },
          { itemId: itemIds['PRF-2ML'], lotId: lotIds['PF26021'], qtySent: d(10), unitCost: d(4500) },
          { itemId: itemIds['NDL-30G'], lotId: null, qtySent: d(1000), unitCost: d(4) },
        ],
      },
    },
  })
  // Ship: deduct from CWH
  await postMovement({ type: MovementType.TRANSFER_OUT, itemId: itemIds['BTX-100U'], branchId: cwhId, lotId: lotIds['BT26041A'], qtyDelta: d(-5), unitCost: d(8500), occurredAt: NOW, createdById: managerId, transferId: transferInTransit.id })
  await postMovement({ type: MovementType.TRANSFER_OUT, itemId: itemIds['PRF-2ML'], branchId: cwhId, lotId: lotIds['PF26021'], qtyDelta: d(-10), unitCost: d(4500), occurredAt: NOW, createdById: managerId, transferId: transferInTransit.id })
  await postMovement({ type: MovementType.TRANSFER_OUT, itemId: itemIds['NDL-30G'], branchId: cwhId, lotId: null, qtyDelta: d(-1000), unitCost: d(4), occurredAt: NOW, createdById: managerId, transferId: transferInTransit.id })

  // 4. Transfer DISCREPANCY: CWH → ASK (sent 10 JUV-VOL, received 9)
  const transferDiscrepancy = await prisma.transfer.create({
    data: {
      docNumber: 'TR-2026-0002',
      status: TransferStatus.DISCREPANCY,
      sourceBranchId: cwhId,
      destBranchId: askId,
      shippedAt: daysAgo(2),
      receivedAt: daysAgo(1),
      notes: 'Replenishment — Juvederm Voluma',
      createdById: managerId,
      shippedById: managerId,
      receivedById: managerId,
      lines: {
        create: [{ itemId: itemIds['JUV-VOL'], lotId: lotIds['JV26032'], qtySent: d(10), qtyReceived: d(9), unitCost: d(6200), discrepancyNote: 'Only 9 units found in box — 1 missing' }],
      },
    },
  })
  await postMovement({ type: MovementType.TRANSFER_OUT, itemId: itemIds['JUV-VOL'], branchId: cwhId, lotId: lotIds['JV26032'], qtyDelta: d(-10), unitCost: d(6200), occurredAt: daysAgo(2), createdById: managerId, transferId: transferDiscrepancy.id })
  await postMovement({ type: MovementType.TRANSFER_IN, itemId: itemIds['JUV-VOL'], branchId: askId, lotId: lotIds['JV26032'], qtyDelta: d(9), unitCost: d(6200), occurredAt: daysAgo(1), createdById: managerId, transferId: transferDiscrepancy.id })

  // 5. Count Session IN_PROGRESS at TLR (SKB category, half counted)
  const soh = await prisma.stockOnHand.findMany({
    where: { branchId: tlrId, item: { category: { code: 'SKB' } } },
    include: { item: true },
  })
  const countSession = await prisma.countSession.create({
    data: {
      docNumber: 'CNT-2026-0001',
      type: CountType.CYCLE,
      status: CountStatus.IN_PROGRESS,
      branchId: tlrId,
      isBlind: true,
      categoryFilter: 'SKB',
      startedAt: NOW,
      notes: 'Skinbooster cycle count',
      createdById: userIds['officer.tlr'] ?? managerId,
      lines: {
        create: soh.map((s, i) => ({
          itemId: s.itemId,
          lotId: s.lotId,
          systemQty: s.qtyOnHand,
          countedQty: i < 2 ? s.qtyOnHand : null,
          countedById: i < 2 ? (userIds['officer.tlr'] ?? managerId) : null,
          countedAt: i < 2 ? NOW : null,
        })),
      },
    },
  })

  // 6. Historical resolved Recall for DY24017
  const dy24017Lot = await prisma.lot.findFirst({ where: { lotNumber: 'DY24017' } })
  if (dy24017Lot) {
    await prisma.recall.create({
      data: {
        docNumber: 'RCL-2026-0001',
        status: RecallStatus.RESOLVED,
        initiatedAt: daysAgo(90),
        resolvedAt: daysAgo(80),
        reason: 'Supplier quality issue — Dysport lot DY24017 subpotency suspected',
        source: 'supplier',
        affectedItemId: itemIds['DYS-500U'],
        affectedLotNumbers: 'DY24017',
        createdById: managerId,
        traces: {
          create: [
            { lotId: dy24017Lot.id, branchId: cwhId, qtyAffected: d(5), qtyHeld: d(5), qtyConsumed: d(0) },
          ],
        },
      },
    })
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('[seed] refusing to run in production')
  }

  console.info('[seed] truncating tables...')
  await truncateAll()

  console.info('[seed] seeding branches...')
  const branchIds = await seedBranches()

  console.info('[seed] seeding zones...')
  await seedZones(branchIds)

  console.info('[seed] seeding categories...')
  const catIds = await seedCategories()

  console.info('[seed] seeding suppliers...')
  const supplierIds = await seedSuppliers()

  console.info('[seed] seeding users...')
  const rawUserIds = await seedUsers(branchIds)

  const userIds: Record<string, string> = {
    manager: rawUserIds['manager'],
    'officer.cwh': rawUserIds['officer'],
    'officer.ctl': rawUserIds['officer'],
    'officer.tlr': rawUserIds['officer'],
    'officer.ask': rawUserIds['officer'],
  }

  // Re-fetch users by email for correct mapping
  const allUsers = await prisma.user.findMany()
  const userByEmail: Record<string, string> = {}
  for (const u of allUsers) {
    userByEmail[u.email.split('@')[0]] = u.id
  }

  console.info('[seed] seeding items...')
  const itemIds = await seedItems(catIds, supplierIds)

  console.info('[seed] seeding reorder rules...')
  await seedReorderRules(itemIds, branchIds, catIds)

  console.info('[seed] seeding lots...')
  const lotIds = await seedLots(itemIds, supplierIds)

  console.info('[seed] seeding current stock...')
  await seedCurrentStock(itemIds, branchIds, lotIds, supplierIds, userByEmail)

  console.info('[seed] seeding demo triggers...')
  await seedCurrentStateTriggers(itemIds, branchIds, lotIds, supplierIds, userByEmail)

  console.info('[seed] complete ✓')
}

main().catch(console.error).finally(() => prisma.$disconnect())
