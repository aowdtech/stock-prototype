# 08 — Seed Data

## Purpose

Define enough seed data to exercise every feature realistically. The seed must produce data that triggers FEFO cases, low-stock alerts, expiring-soon alerts, pending approvals, and at least one transfer in each state.

## Implementation

`prisma/seed.ts` — runs via `prisma db seed` (configured in `package.json`).

```json
{
  "prisma": { "seed": "tsx prisma/seed.ts" }
}
```

The seed:

1. Truncates all tables (development only — guarded by `NODE_ENV !== 'production'`).
2. Inserts master data (branches, zones, categories, suppliers, items, users, reorder rules).
3. Inserts historical movements (12 weeks of receipts and issues) so reports have real data.
4. Inserts current state with intentional alerts.

## Master Data

### Branches

| code | name | type |
|---|---|---|
| `CWH` | Central Warehouse | CENTRAL_WAREHOUSE |
| `CTL` | Branch — Central | CLINIC_BRANCH |
| `TLR` | Branch — Thonglor | CLINIC_BRANCH |
| `ASK` | Branch — Asoke | CLINIC_BRANCH |

### Zones (per branch)

Each branch has:
- `MAIN` — main storage
- `COLD` — cold storage 2-8°C (`isColdChain: true`)
- `QUAR` — quarantine (`isQuarantine: true`)

Central Warehouse additionally has:
- `RECV` — receiving area
- `STAGE` — staging for transfers

### Item Categories

Top-level categories:

| code | name |
|---|---|
| `BTX` | Botulinum Toxin |
| `FIL` | Dermal Filler |
| `SKB` | Skinbooster |
| `TPC` | Topical |
| `CSM` | Consumable |
| `EQP` | Equipment |
| `SKR` | Skincare (resale) |

### Users

| email | fullName | role | branchId |
|---|---|---|---|
| `manager@wind.local` | Dr. Suparat M. | BRANCH_MANAGER | CTL |
| `officer.cwh@wind.local` | Apinya K. | STOCK_OFFICER | CWH |
| `officer.ctl@wind.local` | Niran C. | STOCK_OFFICER | CTL |
| `officer.tlr@wind.local` | Somchai P. | STOCK_OFFICER | TLR |
| `officer.ask@wind.local` | Wanida S. | STOCK_OFFICER | ASK |

### Suppliers

| code | name | contactName | phone |
|---|---|---|---|
| `ALG-TH` | Allergan Thailand | Khun Marisa | 02-555-0101 |
| `GLD-TH` | Galderma Thailand | Khun Pongsak | 02-555-0102 |
| `MRZ-TH` | Merz Pharma TH | Khun Wirat | 02-555-0103 |
| `IPL-AS` | IBSA Asia | Khun Suchart | 02-555-0104 |
| `MED-AS` | Mediplast Asia (consumables) | Khun Anong | 02-555-0105 |
| `LGC-KR` | LG Chem Korea (Rejuran) | Khun Jiyoung | 02-555-0106 |

## Items (32 items total — covers all features)

### Botulinum Toxin (3 items, all lot+expiry, cold chain, controlled)

| sku | name | brand | baseUom | trackingMode | isColdChain | isControlled |
|---|---|---|---|---|---|---|
| `BTX-100U` | Botox 100u | Allergan | VIAL | LOT_AND_EXPIRY | true | true |
| `DYS-500U` | Dysport 500u | Galderma | VIAL | LOT_AND_EXPIRY | true | true |
| `XEO-100U` | Xeomin 100u | Merz | VIAL | LOT_AND_EXPIRY | true | true |

### Dermal Filler (5 items, lot+expiry)

| sku | name | brand | baseUom |
|---|---|---|---|
| `JUV-VOL` | Juvederm Voluma 1ml | Allergan | SYRINGE |
| `JUV-VLR` | Juvederm Volure 1ml | Allergan | SYRINGE |
| `RST-LYFT` | Restylane Lyft 1ml | Galderma | SYRINGE |
| `RST-VOL` | Restylane Volyme 1ml | Galderma | SYRINGE |
| `BLT-BAL` | Belotero Balance 1ml | Merz | SYRINGE |

### Skinbooster (4 items, lot+expiry; some cold chain)

| sku | name | brand | baseUom | isColdChain |
|---|---|---|---|---|
| `PRF-2ML` | Profhilo 2ml | IBSA | SYRINGE | true |
| `RJN-HEAL` | Rejuran Healer 2ml | LG Chem | VIAL | true |
| `RJN-IS` | Rejuran I 1ml | LG Chem | SYRINGE | true |
| `RST-VITAL` | Restylane Vital 1ml | Galderma | SYRINGE | false |

### Topical (5 items, lot+expiry, mostly controlled)

| sku | name | baseUom | isControlled |
|---|---|---|---|
| `HQ-4PCT` | Hydroquinone 4% cream 30g | BOTTLE | true |
| `TRT-005` | Tretinoin 0.05% cream 20g | BOTTLE | true |
| `VTC-SER` | Vitamin C serum 30ml | BOTTLE | false |
| `LDC-CRM` | Lidocaine 5% topical cream 30g | BOTTLE | true |
| `CHX-SOL` | Chlorhexidine 0.5% solution 100ml | BOTTLE | false |

### Consumable (10 items, no tracking)

| sku | name | baseUom |
|---|---|---|
| `NDL-30G` | Needle 30G ½" | PIECE |
| `NDL-32G` | Needle 32G ½" | PIECE |
| `NDL-25G` | Needle 25G 1" | PIECE |
| `SYR-1ML` | Syringe 1ml | PIECE |
| `SYR-3ML` | Syringe 3ml | PIECE |
| `GAU-4X4` | Gauze 4x4" | PIECE |
| `ALC-PAD` | Alcohol pad | PIECE |
| `GLV-NTR-M` | Nitrile glove M (box of 100) | BOX |
| `GLV-NTR-L` | Nitrile glove L (box of 100) | BOX |
| `MAS-N95` | Mask N95 | PIECE |

### Equipment (3 items, no tracking)

| sku | name | baseUom |
|---|---|---|
| `CAN-25G-50` | Cannula 25G × 50mm | PIECE |
| `CAN-22G-70` | Cannula 22G × 70mm | PIECE |
| `MRK-PEN` | Marker pen (skin-safe) | PIECE |

### Skincare resale (2 items, lot+expiry)

| sku | name | brand | baseUom |
|---|---|---|---|
| `SCR-SPF50` | Sunscreen SPF50+ 50ml | WIND | BOTTLE |
| `SCR-MOIST` | Hydrating moisturizer 50ml | WIND | BOTTLE |

## Reorder Rules

For every item × every branch, set rules. Use a programmatic generator with categories:

| Category | minLevel | maxLevel | reorderPoint | safetyStock | leadTimeDays |
|---|---|---|---|---|---|
| BTX | 3 | 15 | 5 | 2 | 14 |
| FIL | 5 | 25 | 8 | 3 | 10 |
| SKB | 4 | 20 | 6 | 2 | 14 |
| TPC | 10 | 50 | 15 | 5 | 7 |
| CSM (per pieces) | 200 | 1500 | 500 | 100 | 7 |
| CSM (per box) | 5 | 20 | 8 | 2 | 7 |
| EQP | 20 | 100 | 30 | 10 | 14 |
| SKR | 10 | 40 | 15 | 5 | 14 |

Central Warehouse has higher levels (3× clinic branch).

## Lots & Stock — Initial State (target current state)

Generate so that the seeded "today" (2026-05-06 Asia/Bangkok) produces:

### At Branch Thonglor (TLR)

| item | lot | mfg | exp | qty | status notes |
|---|---|---|---|---|---|
| Botox 100u | BT26041A | 2026-04-12 | 2027-04-12 | 9 | healthy |
| Botox 100u | BT25092 | 2025-09-15 | 2026-05-13 | 3 | **CRITICAL** (7d) |
| Dysport 500u | DY26020 | 2026-02-15 | 2027-02-15 | 6 | healthy |
| Juvederm Voluma | JV26032 | 2026-03-08 | 2027-09-08 | 13 | healthy |
| Juvederm Voluma | JV25118 | 2024-11-08 | 2026-05-22 | 2 | **WARNING** (16d) |
| Restylane Lyft | RL26010 | 2026-01-10 | 2027-03-10 | 2 | **LOW** (ROP 5) |
| Profhilo 2ml | PF25081 | 2024-08-01 | 2026-05-06 | 1 | **EXPIRED today** |
| Profhilo 2ml | PF26021 | 2026-02-20 | 2027-08-20 | 6 | healthy |
| Rejuran Healer | RJ26013 | 2026-01-20 | 2026-11-02 | 8 | healthy |
| Vitamin C serum | VC26015 | 2026-01-05 | 2027-01-05 | 22 | healthy |
| Lidocaine 5% | LD25099 | 2025-09-20 | 2026-09-20 | 12 | healthy |
| Needle 30G | — | — | — | 1200 | healthy |
| Syringe 1ml | — | — | — | 800 | healthy |
| Cannula 25G×50mm | — | — | — | 45 | healthy |

### At Branch Central (CTL)

Similar pattern, slightly different lots, no expired items but one approaching:

| item | lot | exp | qty | notes |
|---|---|---|---|---|
| Botox 100u | BT26041B | 2027-04-12 | 8 | healthy |
| Dysport 500u | DY26020 | 2027-02-15 | 4 | healthy |
| Xeomin 100u | XM26015 | 2027-03-15 | 5 | healthy |
| Juvederm Voluma | JV26032 | 2027-09-08 | 11 | healthy |
| Restylane Lyft | RL26010 | 2027-03-10 | 7 | healthy |
| Profhilo 2ml | PF26021 | 2027-08-20 | 4 | healthy |
| Belotero Balance | BB26008 | 2027-08-08 | 9 | healthy |
| Hydroquinone 4% | HQ26011 | 2027-05-11 | 18 | healthy |
| Tretinoin 0.05% | TR26008 | 2027-04-08 | 14 | healthy |
| Sunscreen SPF50+ | SS26022 | 2028-04-22 | 25 | healthy |
| Needle 30G | — | — | — | 1500 | healthy |
| Syringe 1ml | — | — | — | 1000 | healthy |

### At Branch Asoke (ASK)

| item | lot | exp | qty | notes |
|---|---|---|---|---|
| Botox 100u | BT26041C | 2027-04-12 | 4 | **LOW** (ROP 5) |
| Dysport 500u | DY26020 | 2027-02-15 | 7 | healthy |
| Juvederm Voluma | JV26032 | 2027-09-08 | 9 | healthy |
| Restylane Volyme | RV26015 | 2027-08-15 | 6 | healthy |
| Profhilo 2ml | PF26021 | 2027-08-20 | 3 | low |
| Rejuran Healer | RJ26013 | 2026-11-02 | 5 | healthy |
| Rejuran I | RI26009 | 2027-09-09 | 8 | healthy |
| Vitamin C serum | VC26015 | 2027-01-05 | 0 | **OUT** |
| Needle 30G | — | — | — | 350 | **LOW** (ROP 500) |
| Syringe 1ml | — | — | — | 600 | healthy |

### At Central Warehouse (CWH)

Bulk inventory, all healthy, larger quantities:

| item | qty |
|---|---|
| Botox 100u | 30 |
| Dysport 500u | 15 |
| Xeomin 100u | 10 |
| Juvederm Voluma | 40 |
| Juvederm Volure | 25 |
| Restylane Lyft | 20 |
| Restylane Volyme | 18 |
| Belotero Balance | 22 |
| Profhilo 2ml | 18 |
| Rejuran Healer | 25 |
| Rejuran I | 20 |
| Restylane Vital | 15 |
| Hydroquinone 4% | 50 |
| Tretinoin 0.05% | 45 |
| Vitamin C serum | 80 |
| Lidocaine 5% | 60 |
| Chlorhexidine 0.5% | 40 |
| Sunscreen SPF50+ | 100 |
| Hydrating moisturizer | 80 |
| Needle 30G | 8000 |
| Needle 32G | 5000 |
| Needle 25G | 4000 |
| Syringe 1ml | 6000 |
| Syringe 3ml | 3000 |
| Gauze | 5000 |
| Alcohol pad | 10000 |
| Nitrile glove M (box) | 60 |
| Nitrile glove L (box) | 40 |
| Mask N95 | 1000 |
| Cannula 25G×50mm | 200 |
| Cannula 22G×70mm | 150 |
| Marker pen | 80 |

### Cost Reference (for seed unit costs)

| item | unit cost (THB) |
|---|---|
| Botox 100u | 8,500 |
| Dysport 500u | 9,200 |
| Xeomin 100u | 7,800 |
| Juvederm Voluma | 6,200 |
| Juvederm Volure | 5,800 |
| Restylane Lyft | 5,500 |
| Restylane Volyme | 5,400 |
| Belotero Balance | 4,800 |
| Profhilo 2ml | 4,500 |
| Rejuran Healer | 3,800 |
| Rejuran I | 3,200 |
| Restylane Vital | 3,000 |
| Hydroquinone 4% | 850 |
| Tretinoin 0.05% | 1,200 |
| Vitamin C serum | 950 |
| Lidocaine 5% | 380 |
| Chlorhexidine 0.5% | 220 |
| Sunscreen SPF50+ | 480 |
| Hydrating moisturizer | 520 |
| Needle 30G | 4 |
| Needle 32G | 5 |
| Needle 25G | 6 |
| Syringe 1ml | 7 |
| Syringe 3ml | 9 |
| Gauze 4x4" | 2 |
| Alcohol pad | 1 |
| Nitrile glove M (box) | 280 |
| Nitrile glove L (box) | 280 |
| Mask N95 | 25 |
| Cannula 25G×50mm | 180 |
| Cannula 22G×70mm | 220 |
| Marker pen | 35 |

## Historical Movements

Generate **12 weeks** of activity ending on the seed "today" (2026-05-06):

- **Weekly receipts** at Central Warehouse from various suppliers — 1 receipt per supplier per ~2 weeks. Each receipt has 3-5 lines.
- **Weekly transfers** Central Warehouse → each clinic branch (Mon morning) — typical replenishment volumes.
- **Daily issues** at each clinic branch — between 5-15 issues per day (USED_IN_TREATMENT mostly), value ranging ฿200-฿20,000.
- **Occasional adjustments** — 1-2 per week, mostly count variances or damage.

The exact dates and quantities are deterministic given a fixed RNG seed (`'wind-clinic-stock-2026'`) so re-seeding produces stable data.

## Current-state Triggers (for the prototype demo)

After all the historical movements, the seed creates:

### One pending Stock Issue
Created by `officer.tlr` for ฿7,400 (above ฿3,000 threshold) — sitting in PENDING_APPROVAL.

### One pending Adjustment
Created by `officer.ask` to write off 2 expired Vitamin C serum bottles — pending Manager.

### One Transfer in IN_TRANSIT
From CWH to TLR, shipped today, not yet received. Contains: 5 Botox 100u (newest lot) + 10 Profhilo 2ml + 1000 Needle 30G.

### One Transfer in DISCREPANCY
From CWH to ASK, shipped 2 days ago, received yesterday with mismatch (sent 10 Juvederm Voluma, received only 9). Sitting awaiting Manager resolution.

### One Count Session in IN_PROGRESS
At TLR, started this morning by `officer.tlr`, type CYCLE, scope = SKB category. Half the lines counted, some with variance.

### One Active Recall (resolved-state demo)
A historical recall on a Dysport lot (`DY24017`) that's already RESOLVED. Used to demonstrate the recall feature without disrupting current state.

## Seed Implementation Skeleton

```ts
// prisma/seed.ts
import { PrismaClient, Prisma, ... } from '@prisma/client';
import { addDays, subWeeks } from 'date-fns';

const prisma = new PrismaClient();
const NOW = new Date('2026-05-06T07:00:00Z'); // 14:00 Bangkok

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('seed: refusing to run in production');
  }

  await truncateAll();
  await seedBranches();
  await seedZones();
  await seedCategories();
  await seedSuppliers();
  await seedUsers();
  await seedItems();
  await seedReorderRules();
  await seedHistoricalMovements();
  await seedCurrentStateTriggers();

  console.info('Seed complete.');
}

main().catch(console.error).finally(() => prisma.$disconnect());
```

Each seeder is a function that uses Prisma's createMany where possible (faster) and individual creates where relations require it.

Movement seeding is the bulk — must use the `postMovement` library function (not bypass it) so weighted average and StockOnHand projections stay correct.

## Re-seeding

Document in `README.md`:

```
pnpm prisma migrate reset --skip-seed && pnpm prisma db seed
```

Or shortcut:

```
pnpm db:reset
```

(adds a `db:reset` script in package.json).
