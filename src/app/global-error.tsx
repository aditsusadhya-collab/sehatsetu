'use client';

import React from 'react';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="bg-canvas font-sans text-ink">
        <main className="mx-auto flex min-h-screen max-w-lg flex-col items-start justify-center gap-4 px-4 py-12">
          <div className="w-full rounded-lg border border-border bg-surface p-6">
            <h1 className="mb-2 text-xl font-semibold">Application Error</h1>
            <p className="mb-4 text-sm text-muted">
              Unable to load the portal right now. For medical emergencies, dial 108 or 112 immediately.
            </p>
            <button
              type="button"
              onClick={reset}
              className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white"
            >
              Reload
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
