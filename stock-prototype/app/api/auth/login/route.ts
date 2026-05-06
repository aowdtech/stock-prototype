import { cookies } from 'next/headers'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { ok, err } from '@/lib/response'
import { ValidationError, NotFoundError } from '@/lib/errors'
import { COOKIE_NAME, serializeSession } from '@/lib/auth'
import type { Session } from '@/lib/auth'

const LoginSchema = z.object({
  email: z.string().email(),
})

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { email } = LoginSchema.parse(body)

    const user = await prisma.user.findUnique({
      where: { email },
      include: { branch: true },
    })

    if (!user || !user.isActive) {
      throw new NotFoundError('User not found or inactive')
    }
    if (!user.branch) {
      throw new ValidationError('User has no branch assigned')
    }

    const session: Session = {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role as Session['user']['role'],
        branchId: user.branch.id,
        branchCode: user.branch.code,
        branchName: user.branch.name,
      },
    }

    const cookieStore = await cookies()
    cookieStore.set(COOKIE_NAME, serializeSession(session), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    })

    console.info(`[auth] login: ${user.email} (${user.role})`)
    return ok({ role: user.role, branchCode: user.branch.code })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return err(new ValidationError(error.issues[0]?.message ?? 'Invalid input'))
    }
    return err(error)
  }
}
