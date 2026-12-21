// Runs once when a Next.js server starts (next dev / next start), before it handles requests.
// Next.js also compiles this file for the Edge runtime, so Node.js-only code is imported inside the
// NEXT_RUNTIME check (the pattern from the Next.js instrumentation guide): the bundler then leaves it
// out of the Edge build instead of warning about Node.js APIs.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { registerNode } = await import('./instrumentation-node');
    await registerNode();
  }
}
