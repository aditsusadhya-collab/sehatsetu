export function PortalLoadingSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8" aria-busy="true" aria-live="polite">
      <div className="mb-4 h-7 w-56 animate-pulse rounded bg-border/60" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="h-32 animate-pulse rounded-lg border border-border bg-surface p-4" />
        <div className="h-32 animate-pulse rounded-lg border border-border bg-surface p-4" />
      </div>
    </div>
  );
}
