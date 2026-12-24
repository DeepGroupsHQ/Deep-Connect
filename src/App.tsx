import { useCallback, useEffect, useRef, useState } from 'react';
import { PublicLayout } from './components/PublicLayout.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { AuthPages } from './pages/AuthPages.tsx';
import { CompanyPages } from './pages/CompanyPages.tsx';
import { WorkspaceShell } from './pages/WorkspaceShell.tsx';
import { TabErrorBoundary } from './components/TabErrorBoundary.tsx';
import { DEEP_CONNECT_ICON_URL } from './components/BrandLogo.tsx';
import {
  LaunchExperience,
  type LaunchStage,
  type PreferredAuthMethod,
} from './components/onboarding/LaunchExperience.tsx';
import { ProfileSetupFlow } from './components/onboarding/ProfileSetupFlow.tsx';
import {
  auth,
  getFirebaseAuthErrorDetails,
  getRedirectResult,
  onAuthStateChanged,
  signOutFirebase,
} from './lib/firebase.ts';
import {
  ApiError,
  apiFetch,
  fetchFirebaseAuthenticatedUser,
  logoutServerSession,
  registerSessionExpiredHandler,
} from './lib/api.ts';
import type { ThemeModePreference } from './types/settings.ts';
import type { PublicRoute, UserProfile } from './types/deepconnect.ts';

function getInitialThemeMode(): ThemeModePreference {
  try {
    const saved = window.localStorage.getItem('deepconnect_theme');
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
  } catch {
    // ignore storage access errors
  }
  return 'light';
}

function resolveEffectiveTheme(mode: ThemeModePreference): 'light' | 'dark' {
  if (mode === 'dark' || mode === 'light') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function hasSeenIntroThisSession(): boolean {
  try {
    return window.sessionStorage.getItem('deepconnect_intro_seen') === '1';
  } catch {
    return false;
  }
}

function markIntroSeenThisSession() {
  try {
    window.sessionStorage.setItem('deepconnect_intro_seen', '1');
  } catch {
    // ignore storage access errors
  }
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [inWorkspace, setInWorkspace] = useState(false);
  const [needsProfileSetup, setNeedsProfileSetup] = useState(false);
  const [publicRoute, setPublicRoute] = useState<PublicRoute>('landing');

  // Opening sequence: APP ICON -> ANIMATED SPLASH -> WELCOME -> ONBOARDING
  // Never re-plays splash during internal navigation; skipped automatically for returning sessions.
  const [showLaunchExperience, setShowLaunchExperience] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('profile')) return false;
    return !hasSeenIntroThisSession();
  });
  const [launchInitialStage, setLaunchInitialStage] = useState<LaunchStage>(() =>
    hasSeenIntroThisSession() ? 'welcome' : 'icon',
  );
  const [preferredAuthMethod, setPreferredAuthMethod] =
    useState<PreferredAuthMethod>('google');

  const [verificationCodePreview, setVerificationCodePreview] = useState<
    string | null
  >(null);
  const [themeMode, setThemeMode] = useState<ThemeModePreference>(getInitialThemeMode);
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme(getInitialThemeMode()),
  );
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const explicitAuthInProgressRef = useRef(false);
  const handlingExpiryRef = useRef(false);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const name = reason instanceof Error ? reason.name : '';
      const message =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : '';
      if (
        name === 'AbortError' ||
        name === 'NotAllowedError' ||
        /aborted|cancelled|canceled|The play\(\) request was interrupted/i.test(message)
      ) {
        event.preventDefault();
        return;
      }
      console.warn('[Deep Connect] Caught unhandled async rejection:', reason);
      event.preventDefault();
    };
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  // Sync dark mode class on <html> including live System Default detection
  useEffect(() => {
    const apply = () => {
      const resolved = resolveEffectiveTheme(themeMode);
      setEffectiveTheme(resolved);
      document.documentElement.classList.toggle('dark', resolved === 'dark');
    };
    apply();
    try {
      window.localStorage.setItem('deepconnect_theme', themeMode);
    } catch {
      // ignore
    }

    if (themeMode !== 'system' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeMode]);

  const handleSetThemeMode = (next: ThemeModePreference) => {
    setThemeMode(next);
    if (user) {
      void apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ themePreference: next }),
      })
        .then((res) => setUser(res.user))
        .catch(() => {
          // non-blocking preference sync
        });
    }
  };

  const handleToggleTheme = () => {
    const next: ThemeModePreference = effectiveTheme === 'dark' ? 'light' : 'dark';
    handleSetThemeMode(next);
  };

  const applyAuthenticatedUser = useCallback(
    (resolvedUser: UserProfile, isNewRegistration = false) => {
      setUser(resolvedUser);
      setAuthNotice(null);
      handlingExpiryRef.current = false;
      if (
        resolvedUser.themePreference === 'dark' ||
        resolvedUser.themePreference === 'light' ||
        resolvedUser.themePreference === 'system'
      ) {
        setThemeMode(resolvedUser.themePreference);
      }
      markIntroSeenThisSession();
      setShowLaunchExperience(false);
      if (isNewRegistration || resolvedUser.profileSetupCompleted === false) {
        setNeedsProfileSetup(true);
        setInWorkspace(false);
      } else {
        setNeedsProfileSetup(false);
        setInWorkspace(true);
      }
    },
    [],
  );

  const clearAuthToLogin = useCallback(
    async (noticeMessage: string | null) => {
      await logoutServerSession();
      try {
        await signOutFirebase();
      } catch {
        // ignore cleanup errors
      }
      setUser(null);
      setVerificationCodePreview(null);
      setNeedsProfileSetup(false);
      setInWorkspace(false);
      markIntroSeenThisSession();
      setShowLaunchExperience(false);
      setPublicRoute('login');
      setAuthNotice(noticeMessage);
    },
    [],
  );

  const handleSessionExpired = useCallback(
    async (message?: string) => {
      if (handlingExpiryRef.current || !userRef.current) return;
      handlingExpiryRef.current = true;
      await clearAuthToLogin(
        message || 'Your session has expired. Please sign in again.',
      );
      window.setTimeout(() => {
        handlingExpiryRef.current = false;
      }, 1000);
    },
    [clearAuthToLogin],
  );

  useEffect(() => {
    registerSessionExpiredHandler((msg) => {
      void handleSessionExpired(msg);
    });
    return () => {
      registerSessionExpiredHandler(null);
    };
  }, [handleSessionExpired]);

  // Single source of truth: Firebase Auth onAuthStateChanged + getRedirectResult on load
  useEffect(() => {
    let active = true;

    const handleRedirectOutcome = async () => {
      try {
        await getRedirectResult(auth);
      } catch (err) {
        if (!active) return;
        const details = getFirebaseAuthErrorDetails(err);
        if (!details.silent && details.message) {
          setShowLaunchExperience(false);
          setPublicRoute('login');
          setAuthNotice(details.message);
        }
      }
    };

    void handleRedirectOutcome();

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;

      // Wait for explicit signup/login form handler to complete profile name sync
      if (explicitAuthInProgressRef.current) {
        return;
      }

      if (!fbUser) {
        setUser(null);
        setNeedsProfileSetup(false);
        setInWorkspace(false);
        setInitializing(false);
        return;
      }

      try {
        const resolvedUser = await fetchFirebaseAuthenticatedUser<UserProfile>(false);
        if (!active) return;
        applyAuthenticatedUser(resolvedUser);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          // Stale or invalid session on load: sign out quietly and show login screen (no error banner)
          const wasActiveInWorkspace = Boolean(userRef.current);
          await clearAuthToLogin(
            wasActiveInWorkspace
              ? 'Your session has expired. Please sign in again.'
              : null,
          );
        } else if (err instanceof ApiError && err.status === 403) {
          await clearAuthToLogin(err.message);
        } else {
          // Transient server or network issue: do not crash; keep login reachable
          setUser(null);
          setNeedsProfileSetup(false);
          setInWorkspace(false);
          setShowLaunchExperience(false);
          setPublicRoute('login');
          setAuthNotice(
            err instanceof Error
              ? err.message
              : 'Temporarily unable to reach the server. Please try again.',
          );
        }
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [applyAuthenticatedUser, clearAuthToLogin]);

  const handleAuthSuccess = (
    loggedInUser: UserProfile,
    codePreview?: string | null,
    options?: { isNewRegistration?: boolean },
  ) => {
    explicitAuthInProgressRef.current = false;
    if (!loggedInUser || typeof loggedInUser.id !== 'number') {
      setAuthNotice('Unable to load your profile. Please sign in again.');
      return;
    }
    if (codePreview) {
      setVerificationCodePreview(codePreview);
    }
    const shouldSetupProfile =
      Boolean(options?.isNewRegistration) ||
      loggedInUser.profileSetupCompleted === false;
    applyAuthenticatedUser(loggedInUser, shouldSetupProfile);
  };

  const handleProfileSetupComplete = (updatedUser: UserProfile) => {
    setUser(updatedUser);
    setNeedsProfileSetup(false);
    setInWorkspace(true);
  };

  const handleSignOut = async () => {
    explicitAuthInProgressRef.current = false;
    handlingExpiryRef.current = false;
    await clearAuthToLogin(null);
  };

  const quotaBanner = gmpQuotaExceeded ? (
    <div className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 dark:text-amber-50 hover:text-amber-800 dark:hover:text-amber-200"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  const authNoticeBanner = authNotice ? (
    <div className="bg-blue-50 dark:bg-blue-950/80 border-b border-blue-200 dark:border-blue-800/60 text-[#07152F] dark:text-blue-100 px-4 py-2.5 text-xs md:text-sm text-center flex items-center justify-center gap-3">
      <span>{authNotice}</span>
      <button
        type="button"
        onClick={() => setAuthNotice(null)}
        className="font-semibold underline cursor-pointer"
      >
        Dismiss
      </button>
    </div>
  ) : null;

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#07152F] text-white">
        <div className="text-center space-y-4">
          <div className="h-16 w-16 rounded-2xl p-[2px] bg-gradient-to-br from-[#0866FF] to-[#6428E8] mx-auto shadow-[0_0_32px_rgba(8,102,255,0.4)]">
            <div className="h-full w-full rounded-[14px] bg-white p-1.5 flex items-center justify-center">
              <img
                src={DEEP_CONNECT_ICON_URL}
                alt="Deep Connect"
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain rounded-lg"
              />
            </div>
          </div>
          <p className="text-xs font-medium tracking-wide text-[#CBD5E1]">
            Opening Deep Connect...
          </p>
        </div>
      </div>
    );
  }

  // Profile Setup immediately after new registration
  if (user && needsProfileSetup) {
    return (
      <TabErrorBoundary
        sectionName="Profile Setup"
        resetKey={user.id}
        onReturnHome={() => {
          setNeedsProfileSetup(false);
          setInWorkspace(true);
        }}
      >
        {quotaBanner}
        <ProfileSetupFlow
          user={user}
          onComplete={handleProfileSetupComplete}
          onSignOut={handleSignOut}
        />
      </TabErrorBoundary>
    );
  }

  // Main Deep Connect Dashboard
  if (user && inWorkspace) {
    return (
      <TabErrorBoundary
        sectionName="Deep Connect Dashboard"
        resetKey={user.id}
        onReturnHome={() => setInWorkspace(true)}
      >
        {quotaBanner}
        <WorkspaceShell
          currentUser={user}
          theme={effectiveTheme}
          themeMode={themeMode}
          onSetThemeMode={handleSetThemeMode}
          onToggleTheme={handleToggleTheme}
          verificationCodePreview={verificationCodePreview}
          onUserUpdated={setUser}
          onVerificationCodeIssued={setVerificationCodePreview}
          onSignOut={handleSignOut}
          onVisitPublicPage={(route) => {
            setShowLaunchExperience(false);
            setPublicRoute(route);
            setInWorkspace(false);
            window.scrollTo({ top: 0 });
          }}
        />
      </TabErrorBoundary>
    );
  }

  // Stages 1–4: App Icon -> Animated Splash -> Welcome -> Onboarding
  if (!user && showLaunchExperience) {
    return (
      <TabErrorBoundary
        sectionName="Deep Connect Launch"
        resetKey={launchInitialStage}
        onReturnHome={() => {
          markIntroSeenThisSession();
          setShowLaunchExperience(false);
          setPublicRoute('login');
        }}
      >
        {quotaBanner}
        {authNoticeBanner}
        <LaunchExperience
          initialStage={launchInitialStage}
          onCompleteToAuth={(mode, method) => {
            markIntroSeenThisSession();
            setShowLaunchExperience(false);
            setPreferredAuthMethod(method || 'google');
            setPublicRoute(mode);
            window.scrollTo({ top: 0 });
          }}
          onVisitPublicPage={(route) => {
            markIntroSeenThisSession();
            setShowLaunchExperience(false);
            setPublicRoute(route);
            window.scrollTo({ top: 0 });
          }}
        />
      </TabErrorBoundary>
    );
  }

  return (
    <TabErrorBoundary
      sectionName="Deep Connect"
      resetKey={publicRoute}
      onReturnHome={() => setPublicRoute('landing')}
    >
      {quotaBanner}
      {authNoticeBanner}
      <PublicLayout
        currentRoute={publicRoute}
        theme={effectiveTheme}
        onToggleTheme={handleToggleTheme}
        onNavigate={(route) => {
          setShowLaunchExperience(false);
          setPublicRoute(route);
        }}
        onEnterWorkspace={() => {
          if (user) {
            setInWorkspace(true);
          } else {
            setPreferredAuthMethod('google');
            setPublicRoute('login');
          }
        }}
        user={user}
      >
        {publicRoute === 'landing' && (
          <LandingPage
            onNavigate={(route) => {
              if (route === 'signup' || route === 'login') setPreferredAuthMethod('google');
              setPublicRoute(route);
            }}
            onEnterWorkspace={() => setInWorkspace(true)}
            user={user}
          />
        )}

        {(publicRoute === 'login' ||
          publicRoute === 'signup' ||
          publicRoute === 'forgot-password') && (
          <AuthPages
            mode={publicRoute}
            initialMethod={preferredAuthMethod}
            onNavigate={(route) => {
              setAuthNotice(null);
              if (route === 'signup' || route === 'login') setPreferredAuthMethod('google');
              setPublicRoute(route);
            }}
            onBackToWelcome={() => {
              setAuthNotice(null);
              markIntroSeenThisSession();
              setLaunchInitialStage('welcome');
              setShowLaunchExperience(true);
            }}
            onBeginAuth={() => {
              explicitAuthInProgressRef.current = true;
            }}
            onAuthAbort={() => {
              explicitAuthInProgressRef.current = false;
            }}
            onAuthSuccess={handleAuthSuccess}
          />
        )}

        {(publicRoute === 'about' ||
          publicRoute === 'contact' ||
          publicRoute === 'privacy' ||
          publicRoute === 'terms' ||
          publicRoute === 'support') && (
          <CompanyPages page={publicRoute} onNavigate={setPublicRoute} />
        )}
      </PublicLayout>
    </TabErrorBoundary>
  );
}
