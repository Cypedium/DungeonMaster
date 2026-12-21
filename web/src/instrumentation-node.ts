import { join } from 'node:path';
import { ensureAccessToken } from './server/auth/envFile';

// Node.js part of src/instrumentation.ts: creates the API access token in .env.local on first start.

export async function registerNode(): Promise<void> {
  const outcome = await ensureAccessToken(join(process.cwd(), '.env.local'));
  if (outcome === 'created') {
    console.info('[auth] Created API_ACCESS_TOKEN in .env.local. Open the app and paste it on the login screen.');
  }
}
