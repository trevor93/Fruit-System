// GET /api/health: what this site is connected to. Names only, never a value (section 13).
import type { Config } from '@netlify/functions';

const has = (k: string) => Boolean(process.env[k]);
export default async () =>
  Response.json({
    ok: true,
    commit: process.env.COMMIT_REF?.slice(0, 7) ?? null,
    records: has('VITE_SUPABASE_URL') && has('SUPABASE_SERVICE_ROLE_KEY'),
    mpesa: has('DARAJA_CONSUMER_KEY') && process.env.MOCK_MODE === 'false',
    hermes: has('HERMES_OWNER_URL'),
  }, { headers: { 'cache-control': 'no-store' } });
export const config: Config = { path: '/api/health' };
