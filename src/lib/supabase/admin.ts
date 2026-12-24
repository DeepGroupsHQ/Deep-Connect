import { config as loadEnv } from 'dotenv';
import path from 'path';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { withSupabase } from '@supabase/server';

if (!process.env['SUPABASE_URL'] && !process.env['VITE_SUPABASE_URL']) {
  loadEnv({ path: path.resolve(process.cwd(), '.env.local'), override: false });
}

export function getSupabaseAdminConfig() {
  const url = process.env['SUPABASE_URL'] || process.env['VITE_SUPABASE_URL'];
  const publishableKey =
    process.env['SUPABASE_PUBLISHABLE_KEY'] ||
    process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
  const secretKey = process.env['SUPABASE_SECRET_KEY'];
  const jwksUrl =
    process.env['SUPABASE_JWKS_URL'] ||
    (url ? `${url.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json` : undefined);

  return { url, publishableKey, secretKey, jwksUrl };
}

export function isSupabaseAdminConfigured(): boolean {
  const { url, secretKey } = getSupabaseAdminConfig();
  return Boolean(url && secretKey && !secretKey.includes('•'));
}

/**
 * Server-only Supabase admin client (bypasses RLS). Never import from client code.
 * Requires an unmasked SUPABASE_SECRET_KEY in the server environment.
 */
export function createSupabaseAdminClient() {
  const { url, secretKey } = getSupabaseAdminConfig();
  if (!url || !secretKey || secretKey.includes('•')) {
    throw new Error(
      'SUPABASE_SECRET_KEY is not configured. Add the unmasked secret key from your Supabase dashboard to .env.local.',
    );
  }
  return createSupabaseJsClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export { withSupabase };
