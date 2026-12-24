import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import {
  ApiError,
  apiFetch,
  fetchFirebaseAuthenticatedUser,
} from '../lib/api.ts';
import {
  auth,
  createUserWithEmailAndPassword,
  extractFirebaseErrorCode,
  getFirebaseAuthErrorDetails,
  GOOGLE_AUTH_CONFIGURED,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithGoogle,
  updateProfile,
} from '../lib/firebase.ts';
import type { PreferredAuthMethod } from '../components/onboarding/LaunchExperience.tsx';
import type { PublicRoute, UserProfile } from '../types/deepconnect.ts';

interface AuthPagesProps {
  mode: 'login' | 'signup' | 'forgot-password';
  initialMethod?: PreferredAuthMethod;
  onNavigate: (route: PublicRoute) => void;
  onBackToWelcome?: () => void;
  onBeginAuth?: () => void;
  onAuthAbort?: () => void;
  onAuthSuccess: (
    user: UserProfile,
    verificationPreview?: string | null,
    options?: { isNewRegistration?: boolean },
  ) => void;
}

const AUTH_EDITORIAL_IMG = '/src/assets/images/redesign_privacy_vault_1797072942211.jpg';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuthErrorDetail {
  message: string;
  code?: string;
  consoleUrl?: string;
  consoleLabel?: string;
}

export const AuthPages: React.FC<AuthPagesProps> = ({
  mode,
  onNavigate,
  onBackToWelcome,
  onBeginAuth,
  onAuthAbort,
  onAuthSuccess,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<AuthErrorDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clearFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const switchMode = (next: PublicRoute) => {
    clearFeedback();
    onNavigate(next);
  };

  const showFirebaseError = (err: unknown) => {
    const details = getFirebaseAuthErrorDetails(err);
    if (details.silent) return;
    setError({
      code: details.code,
      message: details.message,
      consoleUrl: details.consoleUrl,
      consoleLabel: details.consoleLabel,
    });
  };

  const showApiAuthError = (err: ApiError) => {
    console.error(
      '[Deep Connect Auth API Error]',
      err.status,
      err.code,
      err.reason || '',
      err.message,
    );
    let message = err.message;
    switch (err.reason) {
      case 'TOKEN_NOT_YET_VALID':
        message =
          'Your device clock appears slightly out of sync with the server. Please check your date/time and try again.';
        break;
      case 'PROJECT_MISMATCH':
      case 'ISSUER_MISMATCH':
        message =
          'Authentication configuration mismatch between client and server. Please refresh and try again.';
        break;
      case 'CERT_FETCH_FAILED':
        message =
          'The server could not reach Google to verify your sign-in right now. Please try again in a moment.';
        break;
      case 'MISSING_EMAIL':
        message =
          'Your sign-in account did not provide an email address. Please try a different account or Google Sign-In.';
        break;
      default:
        break;
    }
    setError({ code: err.reason || err.code, message });
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError({ message: 'Please enter a valid email address.' });
      return;
    }
    if (!password) {
      setError({ message: 'Please enter your password.' });
      return;
    }

    onBeginAuth?.();
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const user = await fetchFirebaseAuthenticatedUser<UserProfile>(true);
      onAuthSuccess(user, null, {
        isNewRegistration: user.profileSetupCompleted === false,
      });
    } catch (err) {
      onAuthAbort?.();
      if (err instanceof ApiError) {
        showApiAuthError(err);
      } else {
        showFirebaseError(err);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError({ message: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError({ message: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      setError({
        message: 'Password must be at least 6 characters (8+ recommended).',
      });
      return;
    }
    if (password !== confirmPassword) {
      setError({ message: 'Passwords do not match.' });
      return;
    }

    onBeginAuth?.();
    setLoading(true);
    try {
      const credential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      try {
        await updateProfile(credential.user, { displayName: trimmedName });
      } catch (profileErr) {
        console.error(
          '[Deep Connect Firebase Auth Error] updateProfile',
          extractFirebaseErrorCode(profileErr),
          profileErr,
        );
      }
      // Refresh token so name claim is included in the ID token sent to the backend
      await credential.user.getIdToken(true);
      let user = await fetchFirebaseAuthenticatedUser<UserProfile>(true);

      // Guarantee PostgreSQL profile stores the exact full name the user entered
      if (user.displayName !== trimmedName) {
        try {
          const patched = await apiFetch<{ user?: UserProfile }>('/api/me', {
            method: 'PATCH',
            body: JSON.stringify({ displayName: trimmedName }),
          });
          if (patched?.user && typeof patched.user.id === 'number') {
            user = patched.user;
          }
        } catch {
          // non-blocking sync; user can also update it during profile setup
        }
      }

      onAuthSuccess(user, null, { isNewRegistration: true });
    } catch (err) {
      onAuthAbort?.();
      if (err instanceof ApiError) {
        showApiAuthError(err);
      } else {
        showFirebaseError(err);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError({ message: 'Please enter a valid email address.' });
      return;
    }

    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setNotice(
        `Password reset email sent to ${trimmedEmail}. Check your inbox (and spam folder) for the link to set a new password.`,
      );
    } catch (err) {
      showFirebaseError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearFeedback();
    onBeginAuth?.();
    setGoogleLoading(true);
    let redirecting = false;
    try {
      const credential = await signInWithGoogle();
      if (!credential) {
        // Popup was blocked and signInWithRedirect has started
        redirecting = true;
        setNotice('Redirecting to Google Sign-In...');
        return;
      }
      const user = await fetchFirebaseAuthenticatedUser<UserProfile>(true);
      onAuthSuccess(user, null, {
        isNewRegistration: user.profileSetupCompleted === false,
      });
    } catch (err) {
      onAuthAbort?.();
      if (err instanceof ApiError) {
        showApiAuthError(err);
      } else {
        showFirebaseError(err);
      }
    } finally {
      if (!redirecting) {
        setGoogleLoading(false);
      }
    }
  };

  const inputClass =
    'w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-[#111318] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#0866FF] dark:focus:ring-[#60A5FA] focus:border-transparent transition-colors';

  const busy = loading || googleLoading;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F4F3EF] dark:bg-[#09090B] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Deep Navy Panel */}
      <div className="hidden lg:flex lg:col-span-5 relative bg-[#07152F] text-white flex-col justify-start gap-10 px-12 pt-10 pb-12 overflow-hidden border-r border-white/10">
        <img
          src={AUTH_EDITORIAL_IMG}
          alt="Deep Connect cryptographic identity architecture"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07152F]/90 via-[#07152F]/75 to-[#07152F]/95" />
        <div className="absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-[#0866FF]/30 blur-3xl pointer-events-none" />
        <div className="absolute -top-24 -right-16 h-72 w-72 rounded-full bg-[#6428E8]/30 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between">
          <BrandLogo variant="light" size="md" />
        </div>

        <div className="relative z-10 space-y-5 max-w-md">
          <p className="text-xs font-semibold text-[#93C5FD]">
            Deep Technologies · One App. Every Connection.
          </p>
          <h2
            className="font-display text-3xl font-bold tracking-tight leading-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Verified identity for private messaging, communities, and AI.
          </h2>
          <div className="pt-4 border-t border-white/15 space-y-3 text-xs text-[#CBD5E1]">
            <p>01. Email &amp; password or one-tap Google Sign-In</p>
            <p>02. Browser-native RSA-2048 &amp; AES-256-GCM encryption</p>
            <p>03. Firebase-verified sessions across every device &amp; domain</p>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:col-span-7 flex items-start justify-center px-5 pt-8 pb-10 sm:px-10 lg:pt-12">
        <motion.div
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.1 : 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md space-y-5"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 pb-1">
              <div className="lg:hidden">
                <BrandLogo variant="dark" size="sm" />
              </div>
              {onBackToWelcome && (
                <button
                  type="button"
                  onClick={onBackToWelcome}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#525763] dark:text-[#A1A1AA] hover:text-[#0866FF] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Welcome
                </button>
              )}
            </div>

            <h1 className="font-display text-3xl font-bold tracking-tight text-[#111318] dark:text-white">
              {mode === 'login' && 'Welcome back'}
              {mode === 'signup' && 'Create your account'}
              {mode === 'forgot-password' && 'Reset your password'}
            </h1>
            <p className="text-sm text-[#525763] dark:text-[#A1A1AA]">
              {mode === 'login' &&
                'Sign in with your email and password or continue with Google.'}
              {mode === 'signup' &&
                'Register for Deep Connect and personalize your profile in seconds.'}
              {mode === 'forgot-password' &&
                'Enter your email address and we will send you a password reset link.'}
            </p>
          </div>

          <div className="dc-glow-card bg-[#FFFFFF] dark:bg-[#111115] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] p-6 sm:p-7 space-y-5 shadow-sm">
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="auth-error"
                  initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-sm text-rose-800 dark:text-rose-200 leading-relaxed space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{error.message}</span>
                  </div>
                  {error.consoleUrl && (
                    <a
                      href={error.consoleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 underline underline-offset-2 hover:opacity-80"
                    >
                      {error.consoleLabel || 'Open Firebase Console'}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait">
              {notice && (
                <motion.div
                  key="auth-notice"
                  initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
                  className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-sm text-[#07152F] dark:text-blue-100 leading-relaxed flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0866FF] dark:text-[#60A5FA]" />
                  <span>{notice}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* FORGOT / RESET PASSWORD */}
            {mode === 'forgot-password' && (
              <div className="space-y-4">
                <form onSubmit={handleRequestPasswordReset} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-email"
                      className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                    >
                      Account Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reset-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="dc-glow-btn w-full min-h-[46px] py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 rounded-xl shadow-[0_8px_22px_rgba(8,102,255,0.28)] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Sending reset link...
                      </>
                    ) : (
                      'Send Password Reset Email'
                    )}
                  </button>
                </form>

                <div className="pt-2 border-t border-[#DFDDD5] dark:border-[#27272A]">
                  <a
                    href="https://accounts.google.com/signin/recovery"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/60 dark:bg-[#18181D] hover:bg-[#EAE8E1] dark:hover:bg-[#222229] text-xs font-semibold text-[#111318] dark:text-white inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    Using Google Sign-In? Recover Google Account
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}

            {/* SIGN IN */}
            {mode === 'login' && (
              <div className="space-y-4">
                <form onSubmit={handleEmailLogin} className="space-y-3.5" noValidate>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot-password')}
                        className="text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className={`${inputClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <motion.button
                    type="submit"
                    whileHover={prefersReducedMotion || busy ? undefined : { scale: 1.01 }}
                    whileTap={prefersReducedMotion || busy ? undefined : { scale: 0.99 }}
                    disabled={busy}
                    className="dc-glow-btn w-full min-h-[48px] py-2.5 px-5 rounded-xl bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(8,102,255,0.28)] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Signing in...
                      </>
                    ) : (
                      'Sign In'
                    )}
                  </motion.button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t border-[#DFDDD5] dark:border-[#27272A]" />
                  <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                    or
                  </span>
                  <div className="flex-1 border-t border-[#DFDDD5] dark:border-[#27272A]" />
                </div>

                <button
                  type="button"
                  disabled={busy || !GOOGLE_AUTH_CONFIGURED}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[46px] flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F9F8F5] dark:bg-[#18181D] hover:bg-[#EFECE4] dark:hover:bg-[#222229] text-sm font-semibold text-[#111318] dark:text-white transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {googleLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Connecting with Google...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                      Continue with Google
                    </>
                  )}
                </button>
              </div>
            )}

            {/* SIGN UP */}
            {mode === 'signup' && (
              <div className="space-y-4">
                <form onSubmit={handleEmailSignup} className="space-y-3.5" noValidate>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-name"
                      className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your name"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-email"
                      className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-password"
                      className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters (8+ recommended)"
                        className={`${inputClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-confirm-password"
                      className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <motion.button
                    type="submit"
                    whileHover={prefersReducedMotion || busy ? undefined : { scale: 1.01 }}
                    whileTap={prefersReducedMotion || busy ? undefined : { scale: 0.99 }}
                    disabled={busy}
                    className="dc-glow-btn w-full min-h-[48px] py-2.5 px-5 rounded-xl bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(8,102,255,0.28)] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Creating account...
                      </>
                    ) : (
                      'Create Account'
                    )}
                  </motion.button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t border-[#DFDDD5] dark:border-[#27272A]" />
                  <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                    or
                  </span>
                  <div className="flex-1 border-t border-[#DFDDD5] dark:border-[#27272A]" />
                </div>

                <button
                  type="button"
                  disabled={busy || !GOOGLE_AUTH_CONFIGURED}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[46px] flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F9F8F5] dark:bg-[#18181D] hover:bg-[#EFECE4] dark:hover:bg-[#222229] text-sm font-semibold text-[#111318] dark:text-white transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {googleLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Connecting with Google...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                      Continue with Google
                    </>
                  )}
                </button>
              </div>
            )}

            {mode !== 'forgot-password' && (
              <p className="text-[11px] text-center text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                By continuing, you agree to Deep Connect&apos;s{' '}
                <button
                  type="button"
                  onClick={() => switchMode('terms')}
                  className="font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  Terms
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => switchMode('privacy')}
                  className="font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  Privacy Policy
                </button>
                .
              </p>
            )}

            {/* Mode Switch Footer */}
            <div className="pt-4 border-t border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between text-xs text-[#525763] dark:text-[#A1A1AA]">
              {mode === 'login' && (
                <>
                  <span>New to Deep Connect?</span>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              )}
              {mode === 'signup' && (
                <>
                  <span>Already have an account?</span>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </>
              )}
              {mode === 'forgot-password' && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#111318] dark:text-white hover:text-[#0866FF] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign In
                </button>
              )}
            </div>
          </div>

          <p className="text-center text-xs text-[#525763] dark:text-[#71717A] flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Protected by Firebase Authentication &amp; verified ID tokens
          </p>
        </motion.div>
      </div>
    </div>
  );
};
