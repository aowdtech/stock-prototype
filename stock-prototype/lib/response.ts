import { NextResponse } from 'next/server'
import { AppError } from './errors'

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status })
}

export function err(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json(
      { ok: false, error: { code: error.name, message: error.message } },
      { status: error.statusCode },
    )
  }
  console.error('[api] unexpected error:', error)
  return NextResponse.json(
    { ok: false, error: { code: 'InternalServerError', message: 'An unexpected error occurred' } },
    { status: 500 },
  )
}
