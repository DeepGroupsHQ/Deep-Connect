import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Heart,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Play,
  Radio,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { BrandLogo, DEEP_CONNECT_ICON_URL } from '../BrandLogo.tsx';
import type { PublicRoute } from '../../types/deepconnect.ts';

export type LaunchStage = 'icon' | 'splash' | 'welcome' | 'onboarding';

export type PreferredAuthMethod = 'google';

interface LaunchExperienceProps {
  initialStage?: LaunchStage;
  onCompleteToAuth: (
    mode: 'signup' | 'login',
    preferredMethod?: PreferredAuthMethod,
  ) => void;
  onVisitPublicPage: (route: PublicRoute) => void;
  onStageChange?: (stage: LaunchStage) => void;
}

const SPLASH_NODES = [
  { id: 'n1', x: 14, y: 20, r: 3.2, delay: 0 },
  { id: 'n2', x: 32, y: 14, r: 2.6, delay: 0.25 },
  { id: 'n3', x: 70, y: 18, r: 3.4, delay: 0.45 },
  { id: 'n4', x: 86, y: 28, r: 2.5, delay: 0.15 },
  { id: 'n5', x: 20, y: 74, r: 3.0, delay: 0.35 },
  { id: 'n6', x: 42, y: 84, r: 2.6, delay: 0.55 },
  { id: 'n7', x: 76, y: 78, r: 3.3, delay: 0.2 },
  { id: 'n8', x: 88, y: 64, r: 2.4, delay: 0.5 },
  { id: 'n9', x: 50, y: 50, r: 4.0, delay: 0.1 },
];

const SPLASH_EDGES: Array<[number, number]> = [
  [0, 1],
  [1, 8],
  [2, 8],
  [2, 3],
  [0, 4],
  [4, 5],
  [5, 8],
  [6, 8],
  [6, 7],
  [3, 7],
  [1, 2],
  [5, 6],
];

const FLOATING_PARTICLES = [
  { id: 'p1', left: '12%', top: '34%', size: 4, duration: 4.8, delay: 0 },
  { id: 'p2', left: '24%', top: '62%', size: 3, duration: 5.4, delay: 0.4 },
  { id: 'p3', left: '38%', top: '24%', size: 5, duration: 4.2, delay: 0.7 },
  { id: 'p4', left: '64%', top: '28%', size: 4, duration: 5.1, delay: 0.2 },
  { id: 'p5', left: '78%', top: '44%', size: 3, duration: 4.6, delay: 0.9 },
  { id: 'p6', left: '84%', top: '76%', size: 5, duration: 5.8, delay: 0.3 },
  { id: 'p7', left: '54%', top: '74%', size: 4, duration: 4.9, delay: 0.6 },
  { id: 'p8', left: '18%', top: '82%', size: 3, duration: 5.3, delay: 0.8 },
];

interface OnboardingSlideData {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
}

const ONBOARDING_SLIDES: OnboardingSlideData[] = [
  {
    id: 'connect',
    eyebrow: '01 · Messaging & Calls',
    title: 'Connect with Everyone',
    description: 'Chat, share and stay connected with people.',
  },
  {
    id: 'moments',
    eyebrow: '02 · Social & Communities',
    title: 'Share Your Moments',
    description: 'Explore posts, stories, reels and communities.',
  },
  {
    id: 'unified',
    eyebrow: '03 · Unified Ecosystem',
    title: 'Everything in One Place',
    description: 'Experience messaging, channels, AI and more.',
  },
];

function markIntroSeen() {
  try {
    window.sessionStorage.setItem('deepconnect_intro_seen', '1');
  } catch {
    // ignore storage errors
  }
}

const WelcomeIllustration: React.FC<{ reduced: boolean }> = ({ reduced }) => {
  return (
    <div
      className="relative w-full max-w-[430px] aspect-[4/3] mx-auto select-none"
      aria-hidden="true"
    >
      {/* Ambient radial glow */}
      <div className="absolute inset-4 rounded-full bg-gradient-to-tr from-[#0866FF]/35 via-[#6428E8]/30 to-[#38BDF8]/20 blur-3xl pointer-events-none" />

      {/* Connection paths SVG */}
      <svg
        viewBox="0 0 420 315"
        className="absolute inset-0 w-full h-full pointer-events-none"
        fill="none"
      >
        <defs>
          <linearGradient id="dc-arc-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0866FF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#6428E8" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <motion.path
          d="M 88 94 Q 210 38 326 98"
          stroke="url(#dc-arc-1)"
          strokeWidth="1.75"
          strokeDasharray="6 6"
          initial={{ pathLength: reduced ? 1 : 0, opacity: 0.6 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: reduced ? 0 : 1.1, ease: 'easeOut' }}
        />
        <motion.path
          d="M 98 228 Q 210 278 324 218"
          stroke="url(#dc-arc-1)"
          strokeWidth="1.75"
          strokeDasharray="6 6"
          initial={{ pathLength: reduced ? 1 : 0, opacity: 0.6 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: reduced ? 0 : 1.2, delay: 0.2, ease: 'easeOut' }}
        />
        <motion.circle
          cx="210"
          cy="158"
          r="98"
          stroke="rgba(96, 165, 250, 0.22)"
          strokeWidth="1.25"
          initial={{ scale: reduced ? 1 : 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: reduced ? 0 : 0.9 }}
        />
      </svg>

      {/* Center Deep Connect Identity Hub */}
      <motion.div
        initial={{ scale: reduced ? 1 : 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: reduced ? 0 : 0.6, ease: 'easeOut' }}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20"
      >
        <div className="relative flex items-center justify-center">
          <motion.div
            animate={
              reduced
                ? undefined
                : { scale: [1, 1.1, 1], opacity: [0.45, 0.75, 0.45] }
            }
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -inset-4 rounded-3xl bg-gradient-to-tr from-[#0866FF]/50 to-[#6428E8]/50 blur-xl"
          />
          <div className="relative h-20 w-20 rounded-2xl bg-[#0B1C3D]/90 p-2 ring-2 ring-[#60A5FA]/45 shadow-2xl backdrop-blur-md">
            <img
              src={DEEP_CONNECT_ICON_URL}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-xl object-contain bg-white p-0.5"
            />
          </div>
        </div>
      </motion.div>

      {/* Top-Left Messaging Card */}
      <motion.div
        initial={{ opacity: 0, x: reduced ? 0 : -16, y: reduced ? 0 : -10 }}
        animate={{
          opacity: 1,
          x: 0,
          y: reduced ? 0 : [0, -6, 0],
        }}
        transition={{
          opacity: { duration: 0.5, delay: 0.15 },
          x: { duration: 0.5, delay: 0.15 },
          y: reduced ? { duration: 0 } : { duration: 4.5, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="absolute left-2 sm:left-4 top-6 z-20 w-44 sm:w-48 rounded-2xl bg-[#0D2147]/90 border border-white/15 p-3.5 shadow-xl backdrop-blur-md"
      >
        <div className="flex items-center gap-2 mb-2">
          <span className="h-7 w-7 rounded-lg bg-[#0866FF]/25 border border-[#0866FF]/40 flex items-center justify-center text-[#60A5FA]">
            <MessageCircle className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-white truncate">Instant Messaging</p>
            <p className="text-[10px] text-[#94A3B8]">Encrypted chats</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="rounded-xl rounded-tl-sm bg-white/10 px-2.5 py-1.5 text-[10px] text-[#E2E8F0]">
            Ready for tonight&apos;s launch?
          </div>
          <div className="ml-auto w-fit rounded-xl rounded-tr-sm bg-gradient-to-r from-[#0866FF] to-[#6428E8] px-2.5 py-1.5 text-[10px] font-medium text-white">
            Live on Deep Connect!
          </div>
        </div>
      </motion.div>

      {/* Top-Right Social Moments Card */}
      <motion.div
        initial={{ opacity: 0, x: reduced ? 0 : 16, y: reduced ? 0 : -8 }}
        animate={{
          opacity: 1,
          x: 0,
          y: reduced ? 0 : [0, 6, 0],
        }}
        transition={{
          opacity: { duration: 0.5, delay: 0.28 },
          x: { duration: 0.5, delay: 0.28 },
          y: reduced ? { duration: 0 } : { duration: 5.0, repeat: Infinity, ease: 'easeInOut', delay: 0.4 },
        }}
        className="absolute right-2 sm:right-4 top-8 z-20 w-40 sm:w-44 rounded-2xl bg-[#0D2147]/90 border border-white/15 p-3 shadow-xl backdrop-blur-md"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold text-white flex items-center gap-1.5">
            <Play className="w-3 h-3 text-[#A78BFA] fill-[#A78BFA]" />
            Stories &amp; Reels
          </span>
          <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
        </div>
        <div className="flex items-center gap-2">
          {['#0866FF', '#6428E8', '#0EA5E9'].map((col, idx) => (
            <div
              key={col}
              className="h-9 w-9 rounded-full p-0.5"
              style={{
                background: `linear-gradient(135deg, ${col}, #A78BFA)`,
              }}
            >
              <div className="h-full w-full rounded-full bg-[#07152F] flex items-center justify-center text-[10px] font-bold text-white">
                {['AK', 'SR', 'DM'][idx]}
              </div>
            </div>
          ))}
        </div>
      </motion.div>

      {/* Bottom Communities & Channels Card */}
      <motion.div
        initial={{ opacity: 0, y: reduced ? 0 : 16 }}
        animate={{
          opacity: 1,
          y: reduced ? 0 : [0, -5, 0],
        }}
        transition={{
          opacity: { duration: 0.5, delay: 0.4 },
          y: reduced ? { duration: 0 } : { duration: 4.8, repeat: Infinity, ease: 'easeInOut', delay: 0.6 },
        }}
        className="absolute left-1/2 -translate-x-1/2 bottom-3 z-20 w-[260px] sm:w-[290px] rounded-2xl bg-[#0D2147]/95 border border-white/15 px-4 py-3 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#0866FF] to-[#6428E8] flex items-center justify-center text-white shrink-0">
            <Users className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              Communities &amp; Channels
            </p>
            <p className="text-[10px] text-[#94A3B8] truncate">
              Groups · Broadcasts · Deep AI
            </p>
          </div>
        </div>
        <span className="h-7 w-7 rounded-lg bg-white/10 flex items-center justify-center text-[#60A5FA] shrink-0">
          <Sparkles className="w-3.5 h-3.5" />
        </span>
      </motion.div>
    </div>
  );
};

const OnboardingSlideIllustration: React.FC<{
  slideIndex: number;
  reduced: boolean;
}> = ({ slideIndex, reduced }) => {
  if (slideIndex === 0) {
    return (
      <div className="relative w-full max-w-[340px] h-56 mx-auto flex items-center justify-center select-none" aria-hidden="true">
        <div className="absolute inset-6 rounded-full bg-[#0866FF]/25 blur-3xl" />
        <div className="relative w-full space-y-3 px-4">
          <motion.div
            initial={{ opacity: 0, x: reduced ? 0 : -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: reduced ? 0 : 0.45 }}
            className="flex items-end gap-2.5"
          >
            <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#0866FF] to-[#38BDF8] flex items-center justify-center text-xs font-bold text-white shrink-0 shadow-lg">
              AN
            </div>
            <div className="rounded-2xl rounded-bl-sm bg-[#0F254E] border border-white/15 px-3.5 py-2.5 shadow-lg max-w-[210px]">
              <p className="text-xs text-white font-medium">
                Starting the team video huddle in 2 mins!
              </p>
              <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-[#93C5FD]">
                <Lock className="w-2.5 h-2.5" />
                <span>End-to-end encrypted</span>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: reduced ? 0 : 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: reduced ? 0 : 0.45, delay: reduced ? 0 : 0.16 }}
            className="flex items-end justify-end gap-2.5"
          >
            <div className="rounded-2xl rounded-br-sm bg-gradient-to-r from-[#0866FF] to-[#6428E8] px-3.5 py-2.5 shadow-lg max-w-[215px]">
              <p className="text-xs text-white font-medium">
                Joining right now — sharing the playlist too!
              </p>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.45, delay: reduced ? 0 : 0.3 }}
            className="mx-auto w-fit flex items-center gap-3 rounded-xl bg-white/10 border border-white/15 px-3.5 py-2 backdrop-blur-md"
          >
            <span className="h-7 w-7 rounded-lg bg-[#0866FF]/30 flex items-center justify-center text-[#93C5FD]">
              <Video className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-semibold text-white">
              HD Voice &amp; Video Calling
            </span>
          </motion.div>
        </div>
      </div>
    );
  }

  if (slideIndex === 1) {
    return (
      <div className="relative w-full max-w-[340px] h-56 mx-auto flex items-center justify-center select-none" aria-hidden="true">
        <div className="absolute inset-6 rounded-full bg-[#6428E8]/28 blur-3xl" />
        <div className="relative w-full px-4 space-y-3">
          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.4 }}
            className="flex items-center justify-center gap-3"
          >
            {[
              { label: 'You', grad: 'from-[#0866FF] to-[#38BDF8]' },
              { label: 'Design', grad: 'from-[#6428E8] to-[#EC4899]' },
              { label: 'Reels', grad: 'from-[#0866FF] to-[#6428E8]' },
              { label: 'Tech', grad: 'from-[#14B8A6] to-[#0866FF]' },
            ].map((story) => (
              <div key={story.label} className="flex flex-col items-center gap-1">
                <div className={`h-12 w-12 rounded-full p-[2px] bg-gradient-to-tr ${story.grad}`}>
                  <div className="h-full w-full rounded-full bg-[#07152F] flex items-center justify-center text-[11px] font-bold text-white">
                    {story.label.slice(0, 2).toUpperCase()}
                  </div>
                </div>
                <span className="text-[10px] text-[#CBD5E1]">{story.label}</span>
              </div>
            ))}
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: reduced ? 1 : 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reduced ? 0 : 0.45, delay: reduced ? 0 : 0.14 }}
            className="rounded-2xl bg-[#0F254E]/95 border border-white/15 p-3.5 shadow-xl space-y-2.5"
          >
            <div className="h-20 rounded-xl bg-gradient-to-br from-[#0866FF]/40 via-[#6428E8]/35 to-[#07152F] border border-white/10 flex items-center justify-between px-4">
              <div className="space-y-1 text-left">
                <p className="text-xs font-bold text-white">Creator Reels &amp; Posts</p>
                <p className="text-[10px] text-[#CBD5E1]">Photos · Clips · Communities</p>
              </div>
              <span className="h-9 w-9 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-white">
                <ImageIcon className="w-4 h-4" />
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#CBD5E1]">
              <span className="inline-flex items-center gap-1.5 text-white font-medium">
                <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
                Reactions &amp; Replies
              </span>
              <span className="inline-flex items-center gap-1 text-[#93C5FD]">
                <Users className="w-3.5 h-3.5" />
                Communities
              </span>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  const hubItems = [
    { icon: MessageCircle, label: 'Chats', x: -102, y: -56, color: 'from-[#0866FF] to-[#38BDF8]' },
    { icon: Radio, label: 'Channels', x: 102, y: -56, color: 'from-[#6428E8] to-[#A78BFA]' },
    { icon: Sparkles, label: 'Deep AI', x: -104, y: 56, color: 'from-[#2563EB] to-[#6428E8]' },
    { icon: Compass, label: 'Explore', x: 104, y: 56, color: 'from-[#0EA5E9] to-[#0866FF]' },
  ];

  return (
    <div className="relative w-full max-w-[340px] h-56 mx-auto flex items-center justify-center select-none" aria-hidden="true">
      <div className="absolute inset-8 rounded-full bg-gradient-to-r from-[#0866FF]/30 to-[#6428E8]/30 blur-3xl" />

      <svg viewBox="0 0 320 220" className="absolute inset-0 w-full h-full pointer-events-none" fill="none">
        <line x1="160" y1="110" x2="62" y2="56" stroke="rgba(96,165,250,0.4)" strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="160" y1="110" x2="258" y2="56" stroke="rgba(167,139,250,0.4)" strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="160" y1="110" x2="60" y2="164" stroke="rgba(96,165,250,0.4)" strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="160" y1="110" x2="260" y2="164" stroke="rgba(167,139,250,0.4)" strokeWidth="1.5" strokeDasharray="4 4" />
      </svg>

      <motion.div
        initial={{ scale: reduced ? 1 : 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: reduced ? 0 : 0.45 }}
        className="relative z-10 h-16 w-16 rounded-2xl bg-[#0F254E] p-1.5 ring-2 ring-[#60A5FA]/50 shadow-2xl"
      >
        <img
          src={DEEP_CONNECT_ICON_URL}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full rounded-xl object-contain bg-white p-0.5"
        />
      </motion.div>

      {hubItems.map((item, idx) => {
        const Icon = item.icon;
        return (
          <motion.div
            key={item.label}
            initial={{ opacity: 0, scale: reduced ? 1 : 0.75, x: item.x, y: item.y }}
            animate={{ opacity: 1, scale: 1, x: item.x, y: item.y }}
            transition={{
              duration: reduced ? 0 : 0.45,
              delay: reduced ? 0 : 0.1 + idx * 0.08,
            }}
            className="absolute z-10 flex items-center gap-2 rounded-xl bg-[#0F254E]/95 border border-white/15 px-3 py-2 shadow-xl backdrop-blur-md"
          >
            <span className={`h-6 w-6 rounded-lg bg-gradient-to-br ${item.color} flex items-center justify-center text-white`}>
              <Icon className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-semibold text-white">{item.label}</span>
          </motion.div>
        );
      })}
    </div>
  );
};

export const LaunchExperience: React.FC<LaunchExperienceProps> = ({
  initialStage = 'icon',
  onCompleteToAuth,
  onVisitPublicPage,
  onStageChange,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [stage, setStage] = useState<LaunchStage>(initialStage);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState(1);

  const transitionStage = (next: LaunchStage) => {
    setStage(next);
    onStageChange?.(next);
    if (next === 'welcome' || next === 'onboarding') {
      markIntroSeen();
    }
  };

  // Stage 1 (App Icon ~2s) -> Stage 2 (Animated Splash ~2.2s) -> Stage 3 (Welcome)
  useEffect(() => {
    if (stage === 'icon') {
      const duration = prefersReducedMotion ? 900 : 2000;
      const timer = window.setTimeout(() => {
        transitionStage('splash');
      }, duration);
      return () => window.clearTimeout(timer);
    }

    if (stage === 'splash') {
      const duration = prefersReducedMotion ? 900 : 2200;
      const timer = window.setTimeout(() => {
        transitionStage('welcome');
      }, duration);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [stage, prefersReducedMotion]);

  const goToSlide = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= ONBOARDING_SLIDES.length) return;
    setSlideDirection(nextIdx >= slideIndex ? 1 : -1);
    setSlideIndex(nextIdx);
  };

  const handleNextSlide = () => {
    if (slideIndex < ONBOARDING_SLIDES.length - 1) {
      goToSlide(slideIndex + 1);
    } else {
      markIntroSeen();
      onCompleteToAuth('signup', 'google');
    }
  };

  const handleSkipOnboarding = () => {
    markIntroSeen();
    onCompleteToAuth('signup', 'google');
  };

  const currentSlide = ONBOARDING_SLIDES[slideIndex];

  return (
    <div className="min-h-screen w-full bg-[#07152F] text-white relative overflow-hidden flex flex-col">
      {/* Persistent Deep Technologies ambient backdrop */}
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -top-32 -left-24 h-96 w-96 rounded-full bg-[#0866FF]/20 blur-[120px]" />
        <div className="absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-[#6428E8]/22 blur-[120px]" />
      </div>

      <AnimatePresence mode="wait">
        {/* ============================================================
            STAGE 1: APP ICON FIRST SCREEN (~2 seconds)
        ============================================================ */}
        {stage === 'icon' && (
          <motion.section
            key="stage-icon"
            aria-label="Deep Connect Launch"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 1.03 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.45 }}
            className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center min-h-screen"
          >
            <div className="relative flex flex-col items-center">
              {/* Soft Electric Blue + Royal Purple glow behind icon */}
              <motion.div
                initial={{ opacity: 0, scale: 0.7 }}
                animate={
                  prefersReducedMotion
                    ? { opacity: 0.85, scale: 1 }
                    : {
                        opacity: [0.55, 0.9, 0.75],
                        scale: [0.85, 1.08, 1],
                      }
                }
                transition={{ duration: 1.8, ease: 'easeOut' }}
                className="absolute -inset-12 rounded-full bg-gradient-to-tr from-[#0866FF]/55 via-[#6428E8]/45 to-[#38BDF8]/35 blur-3xl pointer-events-none"
              />

              {/* Subtle glowing ring + Official App Icon */}
              <motion.div
                initial={{
                  opacity: 0,
                  scale: prefersReducedMotion ? 1 : 0.78,
                }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  duration: prefersReducedMotion ? 0.2 : 0.75,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="relative"
              >
                <motion.div
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : {
                          scale: [1, 1.09, 1],
                          opacity: [0.5, 0.85, 0.5],
                        }
                  }
                  transition={{
                    duration: 2,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  className="absolute -inset-2.5 rounded-[34px] border border-[#60A5FA]/50 shadow-[0_0_32px_rgba(8,102,255,0.45)] pointer-events-none"
                />

                <div className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-[28px] p-[2px] bg-gradient-to-br from-[#0866FF] via-[#60A5FA] to-[#6428E8] shadow-[0_20px_60px_rgba(8,102,255,0.45)]">
                  <div className="h-full w-full rounded-[26px] bg-white p-2 flex items-center justify-center overflow-hidden">
                    <img
                      src={DEEP_CONNECT_ICON_URL}
                      alt="Deep Connect official app icon"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain rounded-2xl"
                    />
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{
                  opacity: 0,
                  y: prefersReducedMotion ? 0 : 14,
                }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0.2 : 0.65,
                  delay: prefersReducedMotion ? 0 : 0.35,
                  ease: 'easeOut',
                }}
                className="mt-8 space-y-2"
              >
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  Deep{' '}
                  <span className="bg-gradient-to-r from-[#38BDF8] via-[#60A5FA] to-[#A78BFA] bg-clip-text text-transparent">
                    Connect
                  </span>
                </h1>
                <p className="text-sm sm:text-base text-[#CBD5E1] font-medium tracking-wide">
                  One App. Every Connection.
                </p>
              </motion.div>
            </div>
          </motion.section>
        )}

        {/* ============================================================
            STAGE 2: ANIMATED SPLASH SCREEN
        ============================================================ */}
        {stage === 'splash' && (
          <motion.section
            key="stage-splash"
            aria-label="Deep Connect Splash"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.45 }}
            className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 min-h-screen overflow-hidden"
          >
            {!prefersReducedMotion && (
              <motion.div
                aria-hidden="true"
                animate={{
                  opacity: [0.35, 0.65, 0.35],
                  scale: [1, 1.08, 1],
                }}
                transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(8,102,255,0.28),transparent_50%),radial-gradient(circle_at_72%_68%,rgba(100,40,232,0.3),transparent_52%)] pointer-events-none"
              />
            )}

            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="dc-splash-line" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#0866FF" stopOpacity="0.65" />
                  <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.65" />
                </linearGradient>
              </defs>

              {SPLASH_EDGES.map(([fromIdx, toIdx], idx) => {
                const a = SPLASH_NODES[fromIdx];
                const b = SPLASH_NODES[toIdx];
                return (
                  <motion.line
                    key={`${a.id}-${b.id}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="url(#dc-splash-line)"
                    strokeWidth="0.22"
                    initial={{ pathLength: prefersReducedMotion ? 1 : 0, opacity: 0.15 }}
                    animate={{ pathLength: 1, opacity: [0.25, 0.7, 0.4] }}
                    transition={{
                      duration: prefersReducedMotion ? 0 : 1.35,
                      delay: prefersReducedMotion ? 0 : idx * 0.06,
                      ease: 'easeOut',
                    }}
                  />
                );
              })}

              {SPLASH_NODES.map((node) => (
                <motion.g key={node.id}>
                  <motion.circle
                    cx={node.x}
                    cy={node.y}
                    r={node.r * 0.35}
                    fill="#93C5FD"
                    initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.4 }}
                    animate={
                      prefersReducedMotion
                        ? { opacity: 0.8, scale: 1 }
                        : { opacity: [0.35, 1, 0.55], scale: [0.8, 1.25, 0.95] }
                    }
                    transition={{
                      duration: 1.9,
                      delay: prefersReducedMotion ? 0 : node.delay,
                      repeat: prefersReducedMotion ? 0 : Infinity,
                      ease: 'easeInOut',
                    }}
                  />
                </motion.g>
              ))}
            </svg>

            {!prefersReducedMotion && (
              <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                {FLOATING_PARTICLES.map((p) => (
                  <motion.span
                    key={p.id}
                    style={{
                      left: p.left,
                      top: p.top,
                      width: p.size,
                      height: p.size,
                    }}
                    animate={{
                      y: [0, -18, 0],
                      opacity: [0.25, 0.85, 0.25],
                    }}
                    transition={{
                      duration: p.duration,
                      delay: p.delay,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="absolute rounded-full bg-gradient-to-r from-[#60A5FA] to-[#A78BFA] shadow-[0_0_10px_rgba(96,165,250,0.8)]"
                  />
                ))}
              </div>
            )}

            <div className="absolute top-5 right-5 z-20">
              <button
                type="button"
                onClick={() => transitionStage('welcome')}
                className="min-h-[44px] px-4 rounded-xl text-xs font-semibold text-[#CBD5E1] hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
              >
                Skip
              </button>
            </div>

            <div className="relative z-10 flex flex-col items-center text-center max-w-md">
              <motion.div
                initial={{
                  opacity: 0,
                  scale: prefersReducedMotion ? 1 : 0.88,
                  y: prefersReducedMotion ? 0 : 12,
                }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0.2 : 0.7,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="px-6 py-4 rounded-2xl bg-[#0B1C3D]/80 border border-white/15 shadow-2xl backdrop-blur-md"
              >
                <BrandLogo variant="light" size="lg" />
              </motion.div>

              <motion.p
                initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0.2 : 0.55,
                  delay: prefersReducedMotion ? 0 : 0.35,
                }}
                className="mt-5 text-sm sm:text-base font-medium text-[#E2E8F0]"
              >
                One App. Every Connection.
              </motion.p>

              <div className="mt-8 w-44 h-1 rounded-full bg-white/15 overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.7 : 2.0,
                    ease: 'easeInOut',
                  }}
                  style={{ transformOrigin: '0% 50%' }}
                  className="h-full w-full bg-gradient-to-r from-[#0866FF] via-[#60A5FA] to-[#6428E8]"
                />
              </div>

              <p className="mt-4 text-xs text-[#94A3B8]">
                Deep Technologies · Deep Groups
              </p>
            </div>
          </motion.section>
        )}

        {/* ============================================================
            STAGE 3: WELCOME SCREEN
        ============================================================ */}
        {stage === 'welcome' && (
          <motion.section
            key="stage-welcome"
            aria-label="Welcome to Deep Connect"
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -24 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.4 }}
            className="relative z-10 flex-1 flex flex-col min-h-screen"
          >
            <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between gap-4">
              <BrandLogo variant="light" size="md" />
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => onVisitPublicPage('landing')}
                  className="min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-medium text-[#CBD5E1] hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Overview
                </button>
                <button
                  type="button"
                  onClick={() => onCompleteToAuth('login', 'google')}
                  className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Login
                </button>
              </div>
            </header>

            <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-6 text-center lg:text-left order-2 lg:order-1">
                <motion.div
                  initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.45 }}
                  className="space-y-3"
                >
                  <p className="text-xs font-medium text-[#93C5FD]">
                    Deep Technologies
                  </p>
                  <h1
                    className="font-display text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.08] text-white"
                    style={{ textWrap: 'balance' }}
                  >
                    Welcome to{' '}
                    <span className="bg-gradient-to-r from-[#38BDF8] via-[#60A5FA] to-[#A78BFA] bg-clip-text text-transparent">
                      Deep Connect
                    </span>
                  </h1>
                  <p className="text-lg sm:text-xl font-medium text-[#E2E8F0]">
                    One App. Every Connection.
                  </p>
                  <p className="text-sm sm:text-base text-[#94A3B8] max-w-lg mx-auto lg:mx-0 leading-relaxed">
                    Encrypted messaging, vibrant communities, broadcast channels, stories,
                    calling, and intelligent services — brought together in one seamless space.
                  </p>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.45,
                    delay: prefersReducedMotion ? 0 : 0.14,
                  }}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3.5 pt-2 max-w-md mx-auto lg:mx-0"
                >
                  <motion.button
                    type="button"
                    whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => {
                      setSlideIndex(0);
                      setSlideDirection(1);
                      transitionStage('onboarding');
                    }}
                    className="min-h-[50px] px-7 py-3 rounded-xl font-semibold text-sm sm:text-base text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 shadow-[0_12px_32px_rgba(8,102,255,0.4)] inline-flex items-center justify-center gap-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] focus-visible:ring-offset-2 focus-visible:ring-offset-[#07152F] whitespace-nowrap"
                  >
                    Get Started
                    <ArrowRight className="w-4 h-4" />
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={prefersReducedMotion ? undefined : { scale: 1.01 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => onCompleteToAuth('login', 'google')}
                    className="min-h-[50px] px-6 py-3 rounded-xl font-semibold text-sm text-[#E2E8F0] hover:text-white bg-white/5 hover:bg-white/10 border border-white/15 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 whitespace-nowrap"
                  >
                    Already have an account? Login
                  </motion.button>
                </motion.div>
              </div>

              <div className="lg:col-span-6 order-1 lg:order-2">
                <WelcomeIllustration reduced={prefersReducedMotion} />
              </div>
            </main>

            <footer className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#94A3B8]">
              <span>© {new Date().getFullYear()} Deep Technologies · Deep Groups</span>
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => onVisitPublicPage('privacy')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Privacy
                </button>
                <button
                  type="button"
                  onClick={() => onVisitPublicPage('terms')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Terms
                </button>
                <button
                  type="button"
                  onClick={() => onVisitPublicPage('support')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Support
                </button>
              </div>
            </footer>
          </motion.section>
        )}

        {/* ============================================================
            STAGE 4: THREE ANIMATED ONBOARDING SLIDES
        ============================================================ */}
        {stage === 'onboarding' && (
          <motion.section
            key="stage-onboarding"
            aria-label="Deep Connect Onboarding"
            initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -28 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.35 }}
            className="relative z-10 flex-1 flex flex-col justify-between min-h-screen max-w-2xl w-full mx-auto px-5 sm:px-8 py-6 sm:py-8"
          >
            <header className="flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => transitionStage('welcome')}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl text-xs sm:text-sm font-medium text-[#CBD5E1] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Welcome
              </button>

              <BrandLogo variant="light" size="sm" showWordmark={false} />

              <button
                type="button"
                onClick={handleSkipOnboarding}
                className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-[#93C5FD] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                Skip
              </button>
            </header>

            <div className="flex-1 flex flex-col items-center justify-center py-6">
              <div className="w-full rounded-3xl bg-[#0B1C3D]/85 border border-white/12 p-6 sm:p-10 shadow-2xl backdrop-blur-xl overflow-hidden">
                <AnimatePresence mode="wait" custom={slideDirection}>
                  <motion.div
                    key={currentSlide.id}
                    custom={slideDirection}
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, x: slideDirection * 48, scale: 0.97 }
                    }
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, x: slideDirection * -48, scale: 0.97 }
                    }
                    transition={{
                      duration: prefersReducedMotion ? 0.15 : 0.35,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    drag={prefersReducedMotion ? false : 'x'}
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.2}
                    onDragEnd={(_, info) => {
                      if (info.offset.x < -60 && slideIndex < ONBOARDING_SLIDES.length - 1) {
                        goToSlide(slideIndex + 1);
                      } else if (info.offset.x > 60 && slideIndex > 0) {
                        goToSlide(slideIndex - 1);
                      }
                    }}
                    className="space-y-6 text-center"
                  >
                    <OnboardingSlideIllustration
                      slideIndex={slideIndex}
                      reduced={prefersReducedMotion}
                    />

                    <div className="space-y-2.5 max-w-md mx-auto">
                      <p className="text-xs font-medium text-[#93C5FD]">
                        {currentSlide.eyebrow}
                      </p>
                      <h2
                        className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white"
                        style={{ textWrap: 'balance' }}
                      >
                        {currentSlide.title}
                      </h2>
                      <p className="text-sm sm:text-base text-[#CBD5E1] leading-relaxed">
                        {currentSlide.description}
                      </p>
                    </div>
                  </motion.div>
                </AnimatePresence>

                {/* Animated Progress Indicators */}
                <div
                  className="mt-8 flex items-center justify-center gap-2.5"
                  role="tablist"
                  aria-label="Onboarding steps"
                >
                  {ONBOARDING_SLIDES.map((slide, idx) => {
                    const active = idx === slideIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={`Slide ${idx + 1}: ${slide.title}`}
                        onClick={() => goToSlide(idx)}
                        className="min-h-[36px] px-1 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] rounded-full"
                      >
                        <motion.span
                          layout
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className={`block h-2 rounded-full ${
                            active
                              ? 'w-9 bg-gradient-to-r from-[#0866FF] to-[#6428E8]'
                              : 'w-2.5 bg-white/25 hover:bg-white/45'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <footer className="flex items-center justify-between gap-3 pt-2">
              {slideIndex > 0 ? (
                <button
                  type="button"
                  onClick={() => goToSlide(slideIndex - 1)}
                  className="min-h-[48px] px-5 rounded-xl text-sm font-semibold text-[#E2E8F0] hover:text-white bg-white/5 hover:bg-white/10 border border-white/15 inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onCompleteToAuth('login', 'google')}
                  className="min-h-[48px] px-4 rounded-xl text-xs sm:text-sm font-medium text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
                >
                  Login instead
                </button>
              )}

              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={handleNextSlide}
                className="min-h-[48px] px-7 rounded-xl text-sm sm:text-base font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 shadow-[0_10px_28px_rgba(8,102,255,0.38)] inline-flex items-center justify-center gap-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] whitespace-nowrap"
              >
                {slideIndex === ONBOARDING_SLIDES.length - 1 ? 'Get Started' : 'Next'}
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            </footer>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
};
