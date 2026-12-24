import { config as loadEnv } from 'dotenv';
import path from 'path';
import type { Request, Response } from 'express';
import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
} from '@supabase/ssr';

// Ensure .env.local values are loaded for Express server helpers without overriding existing env
if (!process.env['SUPABASE_URL'] && !process.env['VITE_SUPABASE_URL']) {
  loadEnv({ path: path.resolve(process.cwd(), '.env.local'), override: false });
}

export function getSupabaseServerConfig(): {
  url: string | undefined;
  publishableKey: string | undefined;
} {
  return {
    url: process.env['SUPABASE_URL'] || process.env['VITE_SUPABASE_URL'],
    publishableKey:
      process.env['SUPABASE_PUBLISHABLE_KEY'] ||
      process.env['VITE_SUPABASE_PUBLISHABLE_KEY'],
  };
}

export function isSupabaseServerConfigured(): boolean {
  const { url, publishableKey } = getSupabaseServerConfig();
  return Boolean(url && publishableKey);
}

/**
 * Creates a request-scoped, cookie-backed Supabase server client for Express.
 * Always instantiate per request — never share a single client across requests.
 */
export function createClient(req: Request, res: Response) {
  const { url, publishableKey } = getSupabaseServerConfig();
  if (!url || !publishableKey) {
    throw new Error(
      'Supabase server client is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.local.',
    );
  }

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return parseCookieHeader(req.headers.cookie ?? '').map(({ name, value }) => ({
          name,
          value,
        }));
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          if (res.headersSent) continue;
          res.append('Set-Cookie', serializeCookieHeader(name, value, options));
        }
      },
    },
  });
}
