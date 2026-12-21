// Runs once when a Next.js server starts (next dev / next start), before it handles requests.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { join } = await import('node:path');
  const { ensureAccessToken } = await import('./server/auth/envFile');
  const outcome = await ensureAccessToken(join(process.cwd(), '.env.local'));
  if (outcome === 'created') {
    console.info('[auth] Created API_ACCESS_TOKEN in .env.local. Open the app and paste it on the login screen.');
  }
}
