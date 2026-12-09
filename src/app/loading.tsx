export default function RootLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8" aria-busy="true" aria-live="polite">
      <div className="space-y-4 rounded-lg border border-border bg-surface p-6">
        <div className="h-5 w-48 animate-pulse rounded bg-border/60" />
        <div className="h-4 w-full animate-pulse rounded bg-border/40" />
        <div className="h-4 w-2/3 animate-pulse rounded bg-border/40" />
      </div>
    </div>
  );
}
