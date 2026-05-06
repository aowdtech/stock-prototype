import type { Prisma } from '@prisma/client'

type DocPrefix = 'GR' | 'SI' | 'TR' | 'ADJ' | 'CNT' | 'RCL'

async function getMaxSeq(
  tx: Prisma.TransactionClient,
  prefix: DocPrefix,
  year: number,
): Promise<number> {
  let maxDoc: string | null = null

  switch (prefix) {
    case 'GR': {
      const r = await tx.goodsReceipt.findFirst({
        where: { docNumber: { startsWith: `${prefix}-${year}-` } },
        orderBy: { docNumber: 'desc' },
        select: { docNumber: true },
      })
      maxDoc = r?.docNumber ?? null
      break
    }
    case 'SI': {
      const r = await tx.stockIssue.findFirst({
        where: { docNumber: { startsWith: `${prefix}-${year}-` } },
        orderBy: { docNumber: 'desc' },
        select: { docNumber: true },
      })
      maxDoc = r?.docNumber ?? null
      break
    }
    case 'TR': {
      const r = await tx.transfer.findFirst({
        where: { docNumber: { startsWith: `${prefix}-${year}-` } },
        orderBy: { docNumber: 'desc' },
        select: { docNumber: true },
      })
      maxDoc = r?.docNumber ?? null
      break
    }
    case 'ADJ': {
      const r = await tx.adjustment.findFirst({
        where: { docNumber: { startsWith: `${prefix}-${year}-` } },
        orderBy: { docNumber: 'desc' },
        select: { docNumber: true },
      })
      maxDoc = r?.docNumber ?? null
      break
    }
    case 'CNT': {
      const r = await tx.countSession.findFirst({
        where: { docNumber: { startsWith: `${prefix}-${year}-` } },
        orderBy: { docNumber: 'desc' },
        select: { docNumber: true },
      })
      maxDoc = r?.docNumber ?? null
      break
    }
    case 'RCL': {
      const r = await tx.recall.findFirst({
        where: { docNumber: { startsWith: `${prefix}-${year}-` } },
        orderBy: { docNumber: 'desc' },
        select: { docNumber: true },
      })
      maxDoc = r?.docNumber ?? null
      break
    }
  }

  if (!maxDoc) return 0
  const parts = maxDoc.split('-')
  return parseInt(parts[parts.length - 1], 10) || 0
}

export async function nextDocNumber(
  tx: Prisma.TransactionClient,
  prefix: DocPrefix,
): Promise<string> {
  const year = new Date().getFullYear()
  const seq = (await getMaxSeq(tx, prefix, year)) + 1
  return `${prefix}-${year}-${seq.toString().padStart(4, '0')}`
}
