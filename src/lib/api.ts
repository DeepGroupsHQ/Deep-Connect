import { auth, extractFirebaseErrorCode } from './firebase.ts';

export class ApiError extends Error {
  status: number;
  code?: string;
  reason?: string;

  constructor(message: string, status: number, code?: string, reason?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

// Callback triggered when a 401 persists even after forcing user.getIdToken(true)
let sessionExpiredHandler: ((message?: string) => void) | null = null;

export function registerSessionExpiredHandler(
  handler: ((message?: string) => void) | null,
): void {
  sessionExpiredHandler = handler;
}

// No-op shims retained for callers; Firebase Auth onAuthStateChanged + getIdToken() is the sole source of truth
export function setMemorySessionToken(_token: string | null) {
  // intentionally unused — never cache custom tokens or sessions
}

export function getMemorySessionToken(): string | null {
  return null;
}

function notifySessionExpired(message?: string) {
  if (sessionExpiredHandler) {
    sessionExpiredHandler(message);
  }
}

function isValidUserObject(value: unknown): value is { id: number } {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'id' in value &&
      typeof (value as { id?: unknown }).id === 'number',
  );
}

/**
 * Retrieves a fresh Firebase ID token directly from Firebase Auth.
 * Works identically on preview, .run.app, and custom domains with zero server-side secret dependency.
 */
export async function getActiveBearerToken(forceRefresh = false): Promise<string | null> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    console.error('[Deep Connect Auth] getIdToken failed:', code, err);
    if (!forceRefresh) {
      try {
        return await user.getIdToken(true);
      } catch (retryErr) {
        console.error(
          '[Deep Connect Auth] getIdToken(true) retry failed:',
          extractFirebaseErrorCode(retryErr),
          retryErr,
        );
      }
    }
    return null;
  }
}

/**
 * Ensures the authenticated Firebase user's profile is synced with the backend PostgreSQL database
 * using their verified Firebase ID token (zero custom token caching).
 */
export async function fetchFirebaseAuthenticatedUser<TUser = unknown>(
  forceRefresh = false,
): Promise<TUser> {
  const res = await fetchWithAutoRefresh(
    '/api/me',
    { method: 'GET' },
    true,
    forceRefresh,
  );
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : null;

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Unable to load your profile (${res.status})`;
    const errCode =
      data && typeof data === 'object' && 'code' in data
        ? String((data as { code: unknown }).code)
        : undefined;
    const errReason =
      data && typeof data === 'object' && 'reason' in data
        ? String((data as { reason: unknown }).reason)
        : undefined;
    throw new ApiError(errMsg, res.status, errCode, errReason);
  }

  const user = data && typeof data === 'object' && 'user' in data ? (data as { user?: unknown }).user : null;
  if (!isValidUserObject(user)) {
    throw new ApiError('Unable to load your profile. Please sign in again.', 500, 'INVALID_USER_PAYLOAD');
  }
  return user as TUser;
}

export async function logoutServerSession(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'DeepConnect',
      },
    });
  } catch {
    // non-blocking cleanup for any legacy cookie
  }
}

async function fetchWithAutoRefresh(
  url: string,
  init: RequestInit,
  requireAuth: boolean,
  forceInitialRefresh = false,
): Promise<Response> {
  const buildHeaders = (token: string | null) => {
    const headers = new Headers(init.headers);
    headers.set('X-Requested-With', 'DeepConnect');
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
      // Dedicated header avoids proxy/Cloud Run overrides or stripping of Authorization
      headers.set('X-Firebase-Id-Token', token);
    }
    if (
      init.body &&
      typeof init.body === 'string' &&
      !headers.has('Content-Type')
    ) {
      headers.set('Content-Type', 'application/json');
    }
    return headers;
  };

  if (!requireAuth) {
    return fetch(url, {
      ...init,
      headers: buildHeaders(null),
    });
  }

  const initialToken = await getActiveBearerToken(forceInitialRefresh);
  if (!initialToken) {
    throw new ApiError('Please sign in to continue.', 401, 'AUTH_REQUIRED');
  }

  const res = await fetch(url, {
    ...init,
    headers: buildHeaders(initialToken),
  });

  // On 401 / auth error, force-refresh Firebase ID token ONCE and retry
  if (res.status === 401) {
    let reason: string | undefined;
    try {
      const cloned = res.clone();
      const ct = cloned.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const body = (await cloned.json()) as { reason?: unknown };
        if (typeof body?.reason === 'string') reason = body.reason;
      }
    } catch {
      // ignore clone parse errors
    }

    const user = auth.currentUser;
    if (user && (!forceInitialRefresh || reason === 'TOKEN_NOT_YET_VALID')) {
      try {
        if (reason === 'TOKEN_NOT_YET_VALID') {
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }
        const refreshedToken = await user.getIdToken(true);
        const retryRes = await fetch(url, {
          ...init,
          headers: buildHeaders(refreshedToken),
        });
        if (retryRes.status === 401 && !forceInitialRefresh) {
          notifySessionExpired();
        }
        return retryRes;
      } catch (err) {
        console.error(
          '[Deep Connect Auth] Token refresh after 401 failed:',
          extractFirebaseErrorCode(err),
          err,
        );
        if (!forceInitialRefresh) {
          notifySessionExpired();
        }
      }
    } else if (!url.startsWith('/api/auth/') && !forceInitialRefresh) {
      notifySessionExpired();
    }
  }

  return res;
}

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
  options: { requireAuth?: boolean } = { requireAuth: true },
): Promise<T> {
  const res = await fetchWithAutoRefresh(url, init, options.requireAuth !== false);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    const errCode =
      typeof data === 'object' && data && 'code' in data
        ? String((data as { code: unknown }).code)
        : undefined;
    const errReason =
      typeof data === 'object' && data && 'reason' in data
        ? String((data as { reason: unknown }).reason)
        : undefined;
    throw new ApiError(errMsg, res.status, errCode, errReason);
  }

  return data as T;
}

export async function apiUpload<T = unknown>(
  url: string,
  formData: FormData,
  method: 'POST' | 'PUT' | 'PATCH' = 'POST',
): Promise<T> {
  const res = await fetchWithAutoRefresh(url, { method, body: formData }, true);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : await res.text();
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Upload failed (${res.status})`;
    const errCode =
      typeof data === 'object' && data && 'code' in data
        ? String((data as { code: unknown }).code)
        : undefined;
    const errReason =
      typeof data === 'object' && data && 'reason' in data
        ? String((data as { reason: unknown }).reason)
        : undefined;
    throw new ApiError(errMsg, res.status, errCode, errReason);
  }
  return data as T;
}

export async function fetchAuthorizedBlobUrl(url: string): Promise<string> {
  const res = await fetchWithAutoRefresh(url, {}, true);
  if (!res.ok) throw new ApiError('Unable to load attachment', res.status);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function fetchAuthorizedArrayBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetchWithAutoRefresh(url, {}, true);
  if (!res.ok) throw new ApiError('Unable to load encrypted attachment', res.status);
  return res.arrayBuffer();
}

export function getWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function getLiveWebSocketUrl(
  endpoint: '/ws/live-voice' | '/ws/live-translate' | '/ws/live-transcribe',
): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${endpoint}`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'Just now';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs < 86_400_000) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
