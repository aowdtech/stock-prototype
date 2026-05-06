function escapeCell(s: string | number): string {
  const str = String(s)
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildCsv(headers: string[], rows: (string | number)[][]): string {
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ]
  // UTF-8 BOM so Excel opens Thai characters correctly
  return '﻿' + lines.join('\r\n')
}
