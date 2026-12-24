import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileText,
  HelpCircle,
  Layers,
  Lock,
  LogIn,
  Mail,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import type { PublicRoute, UserProfile } from '../types/deepconnect.ts';

interface PublicLayoutProps {
  currentRoute: PublicRoute;
  onNavigate: (route: PublicRoute) => void;
  onEnterWorkspace: () => void;
  user: UserProfile | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  children: React.ReactNode;
}

type SiteSettingsCategory =
  | 'appearance'
  | 'platform'
  | 'verification'
  | 'company'
  | 'governance';

const SETTINGS_CATEGORIES: Array<{
  id: SiteSettingsCategory;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'appearance', label: 'Appearance', icon: SlidersHorizontal },
  { id: 'platform', label: 'Platform', icon: Layers },
  { id: 'verification', label: 'Verification', icon: ShieldCheck },
  { id: 'company', label: 'Company', icon: Building2 },
  { id: 'governance', label: 'Governance & Privacy', icon: Lock },
];

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  currentRoute,
  onNavigate,
  onEnterWorkspace,
  user,
  theme,
  onToggleTheme,
  children,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsCategory, setSettingsCategory] =
    useState<SiteSettingsCategory>('appearance');

  const navItems: Array<{ label: string; route: PublicRoute; hash?: string }> = [
    { label: 'Overview', route: 'landing', hash: 'features' },
    { label: 'Architecture', route: 'landing', hash: 'how-it-works' },
    { label: 'About', route: 'about' },
    { label: 'Support', route: 'support' },
    { label: 'Contact', route: 'contact' },
  ];

  const handleNavClick = (item: { route: PublicRoute; hash?: string }) => {
    setMobileMenuOpen(false);
    setSettingsOpen(false);
    onNavigate(item.route);
    if (item.hash) {
      setTimeout(() => {
        const el = document.getElementById(item.hash!);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 90);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openSettingsAt = (category: SiteSettingsCategory) => {
    setMobileMenuOpen(false);
    setSettingsCategory(category);
    setSettingsOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] transition-colors duration-200">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#F4F3EF]/90 dark:bg-[#09090B]/90 backdrop-blur-md border-b border-[#DFDDD5] dark:border-[#27272A]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
            onClick={() => {
              onNavigate('landing');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF] rounded-lg cursor-pointer shrink-0"
            aria-label="Deep Connect Home"
          >
            <BrandLogo variant={theme === 'dark' ? 'light' : 'dark'} size="md" />
          </motion.button>

          {/* Zone 2: Clean single-line typographic nav links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#525763] dark:text-[#A1A1AA]"
          >
            {navItems.map((item) => {
              const isActive = currentRoute === item.route && !item.hash;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  className={`relative whitespace-nowrap shrink-0 cursor-pointer py-1 transition-colors ${
                    isActive
                      ? 'text-[#111318] dark:text-white font-semibold'
                      : 'hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <motion.span
                      layoutId="public-nav-active-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8]"
                    />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => openSettingsAt('appearance')}
              className="whitespace-nowrap shrink-0 cursor-pointer py-1 inline-flex items-center gap-1.5 hover:text-[#111318] dark:hover:text-white transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="hidden md:flex items-center shrink-0">
            {user ? (
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={onEnterWorkspace}
                className="px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
              >
                Open Workspace
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={() => onNavigate('signup')}
                className="px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
              >
                Get Started
              </motion.button>
            )}
          </div>

          {/* Mobile Menu Trigger */}
          <div className="md:hidden flex items-center gap-1">
            <button
              type="button"
              onClick={() => openSettingsAt('appearance')}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#111318] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Open Settings"
            >
              <Settings className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#111318] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Animated Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -10 }}
              transition={{ duration: prefersReducedMotion ? 0.1 : 0.2 }}
              className="md:hidden border-t border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] px-5 py-5 space-y-2 shadow-lg"
            >
              {navItems.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  className="block w-full min-h-[44px] text-left px-3 py-2.5 text-sm font-medium text-[#111318] dark:text-[#F4F4F5] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] rounded-lg cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => openSettingsAt('appearance')}
                className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 text-sm font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] rounded-lg cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Settings className="w-4 h-4" />
                  Site Settings &amp; Info
                </span>
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="pt-4 border-t border-[#DFDDD5] dark:border-[#27272A] flex flex-col gap-2.5">
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onEnterWorkspace();
                    }}
                    className="w-full min-h-[44px] py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] rounded-lg cursor-pointer"
                  >
                    Open Workspace
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onNavigate('login');
                      }}
                      className="w-full min-h-[44px] py-2.5 px-4 text-sm font-semibold text-[#111318] dark:text-white border border-[#DFDDD5] dark:border-[#27272A] rounded-lg cursor-pointer"
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onNavigate('signup');
                      }}
                      className="w-full min-h-[44px] py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] rounded-lg cursor-pointer"
                    >
                      Create Free Account
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Smooth Animated Route Viewport */}
      <main className="flex-1 flex flex-col">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentRoute}
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -8 }}
            transition={{
              duration: prefersReducedMotion ? 0.1 : 0.28,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="flex-1"
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Clean Minimal Footer — All detailed options organized inside the Settings Panel */}
      <footer className="bg-[#07152F] dark:bg-[#050507] text-[#94A3B8] border-t border-white/10">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1">
            <span className="font-semibold text-white">Deep Connect</span>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()} Deep Technologies · A Division of Deep Groups. All rights reserved.</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:inline text-[#CBD5E1]">
              One App. Every Connection.
            </span>
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              onClick={() => openSettingsAt('appearance')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-[#60A5FA]" />
              Settings &amp; Details
            </motion.button>
          </div>
        </div>
      </footer>

      {/* Dedicated Website Settings Drawer — All Platform, Verification, Appearance, Company & Governance options separated by category */}
      <AnimatePresence>
        {settingsOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0.1 : 0.22 }}
              onClick={() => setSettingsOpen(false)}
              className="fixed inset-0 bg-[#07152F]/60 backdrop-blur-xs"
            />

            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Deep Connect Settings"
              initial={{ x: prefersReducedMotion ? 0 : '100%', opacity: prefersReducedMotion ? 0 : 1 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: prefersReducedMotion ? 0 : '100%', opacity: prefersReducedMotion ? 0 : 1 }}
              transition={{
                type: 'spring',
                stiffness: 360,
                damping: 36,
              }}
              className="relative z-10 w-full max-w-2xl h-full bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] border-l border-[#DFDDD5] dark:border-[#27272A] shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Drawer Header */}
              <div className="px-6 py-4 bg-[#FFFFFF] dark:bg-[#111115] border-b border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-2.5">
                  <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#0866FF] to-[#6428E8] text-white flex items-center justify-center shadow-sm">
                    <Settings className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111318] dark:text-white">
                      Deep Connect Settings
                    </h2>
                    <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                      Organized options for appearance, platform, verification, company &amp; privacy
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close Settings"
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Body: Left Category Rail + Right Option Content */}
              <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
                {/* Separate Setting Categories */}
                <nav
                  aria-label="Setting categories"
                  className="sm:w-52 shrink-0 p-3 bg-[#FFFFFF] dark:bg-[#111115] border-b sm:border-b-0 sm:border-r border-[#DFDDD5] dark:border-[#27272A] flex sm:flex-col gap-1 overflow-x-auto sm:overflow-y-auto"
                >
                  {SETTINGS_CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const active = settingsCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSettingsCategory(cat.id)}
                        className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-[#0866FF] to-[#6428E8] text-white shadow-sm'
                            : 'text-[#525763] dark:text-[#A1A1AA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] hover:text-[#111318] dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </nav>

                {/* Animated Active Setting Panel */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={settingsCategory}
                      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
                      transition={{ duration: prefersReducedMotion ? 0.1 : 0.2 }}
                      className="space-y-5"
                    >
                      {/* 1. APPEARANCE SETTINGS */}
                      {settingsCategory === 'appearance' && (
                        <div className="space-y-4">
                          <div>
                            <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                              Appearance &amp; Theme
                            </h3>
                            <p className="text-xs text-[#525763] dark:text-[#A1A1AA] mt-0.5">
                              Choose between Crisp Light Appearance and Obsidian Dark Mode across Deep Connect.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                if (theme !== 'light') onToggleTheme();
                              }}
                              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                                theme === 'light'
                                  ? 'border-[#0866FF] bg-[#FFFFFF] ring-2 ring-[#0866FF]/20'
                                  : 'border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] hover:border-[#0866FF]/50'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-2">
                                <Sun className="w-5 h-5 text-amber-500" />
                                {theme === 'light' && (
                                  <CheckCircle2 className="w-4 h-4 text-[#0866FF]" />
                                )}
                              </div>
                              <p className="text-sm font-bold text-[#111318] dark:text-white">
                                Light Appearance
                              </p>
                              <p className="text-xs text-[#525763] dark:text-[#A1A1AA] mt-1">
                                Warm porcelain canvas with crisp editorial contrast.
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (theme !== 'dark') onToggleTheme();
                              }}
                              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                                theme === 'dark'
                                  ? 'border-[#6428E8] bg-[#111115] ring-2 ring-[#6428E8]/30'
                                  : 'border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] hover:border-[#6428E8]/50'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-2">
                                <Moon className="w-5 h-5 text-[#60A5FA]" />
                                {theme === 'dark' && (
                                  <CheckCircle2 className="w-4 h-4 text-[#A78BFA]" />
                                )}
                              </div>
                              <p className="text-sm font-bold text-[#111318] dark:text-white">
                                Obsidian Dark Mode
                              </p>
                              <p className="text-xs text-[#525763] dark:text-[#A1A1AA] mt-1">
                                Deep Obsidian &amp; Navy surfaces tuned for low-light focus.
                              </p>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 2. PLATFORM SETTINGS */}
                      {settingsCategory === 'platform' && (
                        <div className="space-y-4">
                          <div>
                            <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                              Platform &amp; Access
                            </h3>
                            <p className="text-xs text-[#525763] dark:text-[#A1A1AA] mt-0.5 leading-relaxed">
                              One App. Every Connection. Unified social discovery, end-to-end encrypted messaging, live WebRTC calling, Gemini AI Studio, 3D maps, and Spotify playback.
                            </p>
                          </div>

                          <div className="divide-y divide-[#DFDDD5] dark:divide-[#27272A] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] overflow-hidden">
                            {[
                              {
                                label: 'Overview',
                                desc: 'Explore unified messaging, social discovery, AI & Spotify features',
                                icon: Compass,
                                action: () => handleNavClick({ route: 'landing', hash: 'features' }),
                              },
                              {
                                label: 'Architecture',
                                desc: 'Review Web Crypto E2EE, WebRTC signaling & Cloud SQL persistence',
                                icon: Layers,
                                action: () => handleNavClick({ route: 'landing', hash: 'how-it-works' }),
                              },
                              {
                                label: 'Create Account',
                                desc: 'Register instantly with your Google account',
                                icon: UserPlus,
                                action: () => handleNavClick({ route: 'signup' }),
                              },
                              {
                                label: 'Sign In',
                                desc: 'Access your existing Deep Connect account and workspace',
                                icon: LogIn,
                                action: () => handleNavClick({ route: 'login' }),
                              },
                            ].map((item) => {
                              const Icon = item.icon;
                              return (
                                <button
                                  key={item.label}
                                  type="button"
                                  onClick={item.action}
                                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                                >
                                  <div className="flex items-start gap-3 min-w-0">
                                    <span className="h-8 w-8 rounded-lg bg-[#0866FF]/10 text-[#0866FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0 mt-0.5">
                                      <Icon className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-[#111318] dark:text-white">
                                        {item.label}
                                      </p>
                                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                                        {item.desc}
                                      </p>
                                    </div>
                                  </div>
                                  <ChevronRight className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA] shrink-0" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* 3. VERIFICATION & IDENTITY */}
                      {settingsCategory === 'verification' && (
                        <div className="space-y-4">
                          <div>
                            <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                              Account Verification
                            </h3>
                            <p className="text-xs text-[#525763] dark:text-[#A1A1AA] mt-0.5">
                              Verify your identity via real Mobile SMS OTP, Email OTP, or Two-Step Verification PIN.
                            </p>
                          </div>

                          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-5 space-y-4">
                            {user ? (
                              <>
                                <div className="flex items-center justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-bold text-[#111318] dark:text-white">
                                      {user.displayName} (@{user.username})
                                    </p>
                                    <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                                      {user.email}
                                    </p>
                                  </div>
                                  <span
                                    className={`text-xs font-semibold ${
                                      user.emailVerified
                                        ? 'text-teal-600 dark:text-teal-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    {user.emailVerified ? 'Verified' : 'Verification pending'}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSettingsOpen(false);
                                    onEnterWorkspace();
                                  }}
                                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 transition-all cursor-pointer"
                                >
                                  Open Workspace Security &amp; Verification Settings
                                </button>
                              </>
                            ) : (
                              <>
                                <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                                  Sign in or verify your mobile number / email address with a real 6-digit OTP to activate your verified Deep ID and end-to-end encryption keys.
                                </p>
                                <div className="flex flex-wrap gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => handleNavClick({ route: 'signup' })}
                                    className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 transition-all cursor-pointer"
                                  >
                                    Verify via Mobile / Email OTP
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleNavClick({ route: 'login' })}
                                    className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-[#111318] dark:text-white border border-[#DFDDD5] dark:border-[#27272A] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                                  >
                                    Sign In
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* 4. COMPANY & SUPPORT */}
                      {settingsCategory === 'company' && (
                        <div className="space-y-4">
                          <div>
                            <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                              Company &amp; Support
                            </h3>
                            <p className="text-xs text-[#525763] dark:text-[#A1A1AA] mt-0.5">
                              Deep Connect · Developed by Deep Technologies · A Division of Deep Groups.
                            </p>
                          </div>

                          <div className="divide-y divide-[#DFDDD5] dark:divide-[#27272A] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] overflow-hidden">
                            {[
                              {
                                label: 'About Deep Connect',
                                desc: 'Learn about Deep Technologies and Deep Groups engineering',
                                icon: Building2,
                                route: 'about' as PublicRoute,
                              },
                              {
                                label: 'Contact',
                                desc: 'Reach our team for product, enterprise, or partnership inquiries',
                                icon: Mail,
                                route: 'contact' as PublicRoute,
                              },
                              {
                                label: 'Help & Support',
                                desc: 'Search FAQs, review deployment guides, or open a support ticket',
                                icon: HelpCircle,
                                route: 'support' as PublicRoute,
                              },
                            ].map((item) => {
                              const Icon = item.icon;
                              return (
                                <button
                                  key={item.label}
                                  type="button"
                                  onClick={() => handleNavClick({ route: item.route })}
                                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                                >
                                  <div className="flex items-start gap-3 min-w-0">
                                    <span className="h-8 w-8 rounded-lg bg-[#6428E8]/12 text-[#6428E8] dark:text-[#A78BFA] flex items-center justify-center shrink-0 mt-0.5">
                                      <Icon className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-[#111318] dark:text-white">
                                        {item.label}
                                      </p>
                                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                                        {item.desc}
                                      </p>
                                    </div>
                                  </div>
                                  <ChevronRight className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA] shrink-0" />
                                </button>
                              );
                            })}
                          </div>

                          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-4 text-xs text-[#525763] dark:text-[#A1A1AA] space-y-1">
                            <p className="font-semibold text-[#111318] dark:text-white">
                              Deep Connect · One App. Every Connection.
                            </p>
                            <p>
                              © {new Date().getFullYear()} Deep Technologies · A Division of Deep Groups. All rights reserved.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* 5. GOVERNANCE & PRIVACY */}
                      {settingsCategory === 'governance' && (
                        <div className="space-y-4">
                          <div>
                            <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                              Governance &amp; Privacy
                            </h3>
                            <p className="text-xs text-[#525763] dark:text-[#A1A1AA] mt-0.5">
                              Review our legal terms, data privacy commitments, and direct security disclosure contact.
                            </p>
                          </div>

                          <div className="divide-y divide-[#DFDDD5] dark:divide-[#27272A] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] overflow-hidden">
                            {[
                              {
                                label: 'Privacy Policy',
                                desc: 'How we protect profile data, messages, and account deletion rights',
                                icon: Lock,
                                route: 'privacy' as PublicRoute,
                              },
                              {
                                label: 'Terms & Conditions',
                                desc: 'Account security responsibilities, acceptable use & moderation',
                                icon: FileText,
                                route: 'terms' as PublicRoute,
                              },
                            ].map((item) => {
                              const Icon = item.icon;
                              return (
                                <button
                                  key={item.label}
                                  type="button"
                                  onClick={() => handleNavClick({ route: item.route })}
                                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                                >
                                  <div className="flex items-start gap-3 min-w-0">
                                    <span className="h-8 w-8 rounded-lg bg-[#0866FF]/10 text-[#0866FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0 mt-0.5">
                                      <Icon className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-[#111318] dark:text-white">
                                        {item.label}
                                      </p>
                                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                                        {item.desc}
                                      </p>
                                    </div>
                                  </div>
                                  <ChevronRight className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA] shrink-0" />
                                </button>
                              );
                            })}
                          </div>

                          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-4 space-y-1.5 text-xs">
                            <p className="font-semibold text-[#111318] dark:text-white">
                              Security &amp; Support Inquiries
                            </p>
                            <p className="text-[#525763] dark:text-[#A1A1AA]">
                              Contact Deep Technologies Security directly at{' '}
                              <a
                                href="mailto:deepgroupshq@gmail.com"
                                className="font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline"
                              >
                                deepgroupshq@gmail.com
                              </a>
                            </p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
