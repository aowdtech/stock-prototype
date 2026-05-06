import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <div className="text-4xl font-medium text-muted-foreground mb-2">404</div>
        <p className="text-sm text-muted-foreground mb-4">Page not found</p>
        <Link
          href="/dashboard"
          className="text-xs underline text-muted-foreground hover:text-foreground"
        >
          Back to dashboard
        </Link>
      </div>
    </div>
  )
}
