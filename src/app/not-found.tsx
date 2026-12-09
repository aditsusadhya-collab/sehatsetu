import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-start justify-center px-4 py-12">
      <div className="w-full rounded-lg border border-border bg-surface p-6">
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">404</p>
        <h1 className="mb-2 text-xl font-semibold text-ink">Page not found</h1>
        <p className="mb-5 text-sm text-muted">
          The requested page does not exist or you may not have access to it.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
          >
            Return Home
          </Link>
          <Link
            href="/emergency"
            className="inline-flex min-h-11 items-center rounded-md border border-border bg-canvas px-4 py-2 text-sm font-medium text-ink"
          >
            Emergency Numbers (108 / 112)
          </Link>
        </div>
      </div>
    </main>
  );
}
