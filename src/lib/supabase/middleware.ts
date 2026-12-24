import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient, isSupabaseServerConfigured } from './server.ts';

export interface SupabaseRequest extends Request {
  supabase?: SupabaseClient;
}

/**
 * Express middleware equivalent of Supabase's Next.js session-refresh middleware.
 * Attaches a request-scoped Supabase client to `req.supabase` and refreshes any active
 * Supabase auth session cookies via `getUser()`. Safely no-ops if Supabase env vars are unset.
 */
export function createSupabaseSessionMiddleware() {
  return async (req: SupabaseRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!isSupabaseServerConfigured()) {
      next();
      return;
    }

    try {
      const supabase = createClient(req, res);
      req.supabase = supabase;
      // Only refresh if Supabase auth cookies are present on the incoming request
      if (req.headers.cookie && req.headers.cookie.includes('sb-')) {
        await supabase.auth.getUser();
      }
    } catch (error) {
      console.warn(
        '[Supabase middleware] Session refresh skipped:',
        error instanceof Error ? error.message : String(error),
      );
    }

    next();
  };
}

export const supabaseSessionMiddleware = createSupabaseSessionMiddleware();
