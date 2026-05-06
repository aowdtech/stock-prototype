import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { Sidebar } from '@/components/layout/sidebar'
import { Topbar } from '@/components/layout/topbar'
import { Toaster } from '@/components/ui/sonner'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let session
  try {
    session = await getSession()
  } catch {
    redirect('/login')
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar session={session} />
      <div className="flex flex-1 flex-col overflow-hidden min-w-0">
        <Topbar session={session} />
        <main className="flex-1 overflow-y-auto px-6 py-4">{children}</main>
      </div>
      <Toaster position="top-right" richColors closeButton />
    </div>
  )
}
