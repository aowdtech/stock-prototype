import { cookies } from 'next/headers'
import { ok } from '@/lib/response'
import { COOKIE_NAME } from '@/lib/auth'

export async function POST() {
  const cookieStore = await cookies()
  cookieStore.delete(COOKIE_NAME)
  console.info('[auth] logout')
  return ok({ loggedOut: true })
}
