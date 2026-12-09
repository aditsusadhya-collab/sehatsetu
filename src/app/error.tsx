'use client';

import React from 'react';
import Link from 'next/link';

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-start justify-center gap-4 px-4 py-12">
      <div className="w-full rounded-lg border border-border bg-surface p-6">
        <h1 className="mb-2 text-xl font-semibold text-ink">Something went wrong</h1>
        <p className="mb-4 text-sm text-muted">
          An unexpected error occurred while loading this page. Your clinical data remains safe on the server.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={reset}
            className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
          >
            Try again
          </button>
          <Link
            href="/emergency"
            className="inline-flex min-h-11 items-center rounded-md border border-status-urgent/40 bg-status-urgent-bg px-4 py-2 text-sm font-medium text-status-urgent"
          >
            Emergency Numbers (108 / 112)
          </Link>
        </div>
      </div>
    </main>
  );
}
