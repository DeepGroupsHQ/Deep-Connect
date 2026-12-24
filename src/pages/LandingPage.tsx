import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { PublicRoute, UserProfile } from '../types/deepconnect.ts';

interface LandingPageProps {
  onNavigate: (route: PublicRoute) => void;
  onEnterWorkspace: () => void;
  user: UserProfile | null;
}

const HERO_IMG = '/src/assets/images/redesign_hero_studio_1797072942597.jpg';
const VAULT_IMG = '/src/assets/images/redesign_privacy_vault_1797072942211.jpg';
const CREATOR_IMG = '/src/assets/images/redesign_creator_desk_1797072941370.jpg';

const CAPABILITY_INDEX = [
  {
    num: '01',
    title: 'Encrypted Messaging',
    detail: 'AES-256-GCM chats, voice notes, polls, reactions, and WebRTC calls.',
  },
  {
    num: '02',
    title: 'Social, Reels & Channels',
    detail: '24-hour status updates, vertical short videos, and public broadcasts.',
  },
  {
    num: '03',
    title: 'Deep AI & 3D Maps',
    detail: 'Bilingual English–Telugu assistant, live translation, and 3D explorer.',
  },
  {
    num: '04',
    title: 'Spotify & Live Rooms',
    detail: 'Embedded Spotify tracks in chat plus a persistent background music bar.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  onEnterWorkspace,
  user,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const fadeUp = (delay = 0) => ({
    initial: { opacity: 0, y: prefersReducedMotion ? 0 : 18 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 as const },
    transition: {
      duration: prefersReducedMotion ? 0.1 : 0.45,
      delay: prefersReducedMotion ? 0 : delay,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  });

  return (
    <div className="bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] transition-colors">
      {/* EDITORIAL ARCHITECTURAL HERO */}
      <section className="border-b border-[#DFDDD5] dark:border-[#27272A]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReducedMotion ? 0.1 : 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-6 flex flex-col justify-between space-y-10"
            >
              <div className="space-y-6">
                <p className="text-xs font-medium text-[#525763] dark:text-[#A1A1AA]">
                  Deep Technologies · A Division of Deep Groups
                </p>

                <h1
                  className="font-display font-bold tracking-tight text-[#111318] dark:text-white leading-[1.03]"
                  style={{
                    fontSize: 'clamp(2.6rem, 5vw, 4.35rem)',
                    textWrap: 'balance',
                  }}
                >
                  One App. Every Connection.
                </h1>

                <p className="text-base sm:text-lg text-[#525763] dark:text-[#A1A1AA] leading-relaxed max-w-xl">
                  Deep Connect brings end-to-end encrypted messaging, social feeds, 24-hour stories, live WebRTC calling, bilingual Gemini AI, 3D maps, and Spotify listening into one quiet, fast workspace.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  {user ? (
                    <motion.button
                      type="button"
                      whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                      onClick={onEnterWorkspace}
                      className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 rounded-xl shadow-[0_10px_24px_rgba(8,102,255,0.28)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open Workspace
                      <ArrowRight className="w-4 h-4" />
                    </motion.button>
                  ) : (
                    <>
                      <motion.button
                        type="button"
                        whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                        onClick={() => onNavigate('signup')}
                        className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 rounded-xl shadow-[0_10px_24px_rgba(8,102,255,0.28)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Create Free Account
                        <ArrowRight className="w-4 h-4" />
                      </motion.button>
                      <motion.button
                        type="button"
                        whileHover={prefersReducedMotion ? undefined : { x: 2 }}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                        onClick={() => onNavigate('login')}
                        className="inline-flex items-center gap-1.5 px-4 py-3.5 text-sm font-semibold text-[#111318] dark:text-[#F4F4F5] hover:text-[#0866FF] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Sign in to existing account
                        <ArrowUpRight className="w-4 h-4" />
                      </motion.button>
                    </>
                  )}
                </div>
              </div>

              <div className="pt-6 border-t border-[#DFDDD5] dark:border-[#27272A] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#525763] dark:text-[#A1A1AA]">
                <span>English, Telugu &amp; Hindi UI</span>
                <span aria-hidden="true">·</span>
                <span>Web Crypto E2EE</span>
                <span aria-hidden="true">·</span>
                <span>Cloud SQL Persistent History</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: prefersReducedMotion ? 0.1 : 0.55, delay: prefersReducedMotion ? 0 : 0.08 }}
              className="lg:col-span-6 flex"
            >
              <div className="relative w-full rounded-2xl overflow-hidden border border-[#DFDDD5] dark:border-[#27272A] bg-[#EAE8E1] dark:bg-[#18181D] min-h-[300px] lg:min-h-[460px] group">
                <img
                  src={HERO_IMG}
                  alt="Sunlit architectural creative communication studio representing Deep Connect"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute bottom-6 left-6 right-6 text-white space-y-1">
                  <p className="text-xs text-white/75">
                    Unified Communication Studio · Built for Web &amp; Mobile
                  </p>
                  <p className="font-display text-lg sm:text-xl font-semibold leading-snug max-w-md">
                    Built for public creativity and private conversations without switching apps.
                  </p>
                </div>
              </div>
            </motion.div>
          </div>

          {/* 4-COLUMN CAPABILITY INDEX STRIP BELOW HERO */}
          <div className="mt-14 pt-8 border-t border-[#DFDDD5] dark:border-[#27272A] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {CAPABILITY_INDEX.map((item, idx) => (
              <motion.div
                key={item.num}
                {...fadeUp(idx * 0.06)}
                className="space-y-2"
              >
                <p className="font-mono text-xs font-medium text-[#0866FF] dark:text-[#60A5FA] tabular-nums">
                  {item.num}
                </p>
                <h2 className="font-display text-base font-bold text-[#111318] dark:text-white">
                  {item.title}
                </h2>
                <p className="text-sm text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                  {item.detail}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* EDITORIAL CHAPTER 01: CREATOR & SOCIAL ECOSYSTEM */}
      <section id="features" className="py-20 lg:py-28 border-b border-[#DFDDD5] dark:border-[#27272A]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 space-y-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <motion.div {...fadeUp(0)} className="lg:col-span-7">
              <div className="rounded-2xl overflow-hidden border border-[#DFDDD5] dark:border-[#27272A] bg-[#EAE8E1] dark:bg-[#18181D] aspect-[4/3] group">
                <img
                  src={CREATOR_IMG}
                  alt="Modern creator studio desk for Deep Reels, channels, and Spotify playlists"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              </div>
            </motion.div>

            <motion.div {...fadeUp(0.1)} className="lg:col-span-5 space-y-6">
              <p className="font-mono text-xs text-[#0866FF] dark:text-[#60A5FA] tabular-nums">
                01. Social, Audio &amp; Creator Studio
              </p>
              <h2
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                Publish posts, Deep Reels, and Spotify soundtracks in one stream
              </h2>
              <p className="text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                Share photos, vertical short videos, 24-hour status updates, and public channel broadcasts. Attach embedded Spotify tracks or playlists directly into conversations and keep listening through the persistent floating player while navigating every module.
              </p>

              <dl className="pt-4 border-t border-[#DFDDD5] dark:border-[#27272A] space-y-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="font-semibold text-[#111318] dark:text-white">Multi-Emoji Reactions</dt>
                  <dd className="text-[#525763] dark:text-[#A1A1AA] text-right">Posts, Reels, Channels &amp; Chats</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-semibold text-[#111318] dark:text-white">Spotify Integration</dt>
                  <dd className="text-[#525763] dark:text-[#A1A1AA] text-right">Inline Embeds + Background Bar</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-semibold text-[#111318] dark:text-white">Live Audio &amp; Video Rooms</dt>
                  <dd className="text-[#525763] dark:text-[#A1A1AA] text-right">Screen Share + Live Captions</dd>
                </div>
              </dl>
            </motion.div>
          </div>

          {/* EDITORIAL CHAPTER 02: CRYPTOGRAPHIC PRIVACY & REAL-TIME ARCHITECTURE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <motion.div {...fadeUp(0.05)} className="lg:col-span-5 order-2 lg:order-1 space-y-6">
              <p className="font-mono text-xs text-[#6428E8] dark:text-[#A78BFA] tabular-nums">
                02. End-to-End Privacy &amp; Intelligence
              </p>
              <h2
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                Browser-native encryption paired with bilingual AI and 3D maps
              </h2>
              <p className="text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                Private conversations use RSA-OAEP-2048 identity keys and AES-256-GCM channel encryption directly inside your browser. Alongside encrypted threads, launch Deep AI in English and Telugu, translate messages in real time, or explore locations in interactive 3D maps.
              </p>

              <dl className="pt-4 border-t border-[#DFDDD5] dark:border-[#27272A] space-y-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="font-semibold text-[#111318] dark:text-white">Cryptography</dt>
                  <dd className="text-[#525763] dark:text-[#A1A1AA] text-right">RSA-2048 + AES-256-GCM</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-semibold text-[#111318] dark:text-white">Deep Translate</dt>
                  <dd className="text-[#525763] dark:text-[#A1A1AA] text-right">12+ Languages · On-Demand</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-semibold text-[#111318] dark:text-white">Account Protection</dt>
                  <dd className="text-[#525763] dark:text-[#A1A1AA] text-right">2FA PIN, Chat Locks &amp; Deep ID</dd>
                </div>
              </dl>
            </motion.div>

            <motion.div {...fadeUp(0.12)} className="lg:col-span-7 order-1 lg:order-2">
              <div className="rounded-2xl overflow-hidden border border-[#DFDDD5] dark:border-[#27272A] bg-[#EAE8E1] dark:bg-[#18181D] aspect-[4/3] group">
                <img
                  src={VAULT_IMG}
                  alt="Obsidian geometric monolith symbolizing Deep Connect end-to-end encryption"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ARCHITECTURE STEPS */}
      <section
        id="how-it-works"
        className="py-20 lg:py-24 bg-[#FFFFFF] dark:bg-[#111115] border-b border-[#DFDDD5] dark:border-[#27272A]"
      >
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8">
          <motion.div {...fadeUp(0)} className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA]">
                How It Works
              </p>
              <h2
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                One Deep ID across every circle, channel, and call
              </h2>
            </div>
            <p className="text-sm text-[#525763] dark:text-[#A1A1AA] max-w-md">
              Built on Cloud SQL persistence, live WebSockets, and WebRTC signaling so your conversations stay fast and reliable on desktop and mobile.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 border-t border-[#DFDDD5] dark:border-[#27272A]">
            {[
              {
                step: '01.',
                title: 'Claim your Deep ID',
                desc: 'Sign in with Google, generate your scannable QR profile card, and automatically provision Web Crypto identity keys.',
              },
              {
                step: '02.',
                title: 'Join circles & stream together',
                desc: 'Follow creators, join private family or professional circles, browse Spotify playlists, and react to posts, stories, and reels.',
              },
              {
                step: '03.',
                title: 'Connect with AI & live calls',
                desc: 'Start encrypted chats, drop into live audio rooms, translate conversations across languages, or ask Deep AI directly inside your workflow.',
              },
            ].map((item, idx) => (
              <motion.div
                key={item.step}
                {...fadeUp(idx * 0.08)}
                className={`py-8 md:px-8 first:md:pl-0 last:md:pr-0 space-y-3 ${
                  idx > 0
                    ? 'border-t md:border-t-0 md:border-l border-[#DFDDD5] dark:border-[#27272A]'
                    : ''
                }`}
              >
                <p className="font-mono text-sm font-semibold text-[#0866FF] dark:text-[#60A5FA] tabular-nums">
                  {item.step}
                </p>
                <h3 className="font-display text-xl font-bold text-[#111318] dark:text-white">
                  {item.title}
                </h3>
                <p className="text-sm text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                  {item.desc}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CLOSING EDITORIAL CTA */}
      <section className="py-20 lg:py-24 bg-[#F4F3EF] dark:bg-[#09090B]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8">
          <motion.div
            {...fadeUp(0)}
            className="rounded-2xl bg-[#07152F] border border-white/10 p-8 sm:p-12 lg:p-16 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8 text-white relative overflow-hidden"
          >
            <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[#6428E8]/30 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-[#0866FF]/25 blur-3xl" aria-hidden="true" />

            <div className="relative z-10 space-y-3 max-w-xl">
              <p className="text-xs font-medium text-[#93C5FD]">
                Deep Connect · Engineered by Deep Technologies
              </p>
              <h2
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                Step into a calmer, faster communication studio
              </h2>
              <p className="text-sm sm:text-base text-[#CBD5E1] leading-relaxed">
                Create your free account to unlock encrypted chat, Deep Reels, Gemini AI, 3D maps, and built-in Spotify listening.
              </p>
            </div>
            <div className="relative z-10 flex flex-wrap items-center gap-3 shrink-0">
              {user ? (
                <motion.button
                  type="button"
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  onClick={onEnterWorkspace}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Workspace
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
              ) : (
                <>
                  <motion.button
                    type="button"
                    whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => onNavigate('signup')}
                    className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-[#07152F] bg-white hover:bg-[#E2E8F0] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Create Free Account
                    <ArrowRight className="w-4 h-4" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => onNavigate('login')}
                    className="px-6 py-3.5 text-sm font-semibold text-white border border-white/20 hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In
                  </motion.button>
                </>
              )}
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
};
