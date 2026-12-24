import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Accessibility,
  Bell,
  Box,
  Brain,
  Calendar,
  CircleDot,
  Compass,
  Film,
  Globe,
  Home,
  Languages,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Music2,
  NotebookPen,
  Phone,
  QrCode,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Subtitles,
  User,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { TRANSLATE_LANGUAGES, UI_LANGUAGES, type UiLanguageCode } from '../../lib/i18n.ts';
import { useEcosystem, type TextScaleOption } from '../../contexts/EcosystemContext.tsx';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';
import type { UserProfile, WorkspaceTab } from '../../types/deepconnect.ts';

interface EcosystemHubDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: WorkspaceTab;
  currentUser: UserProfile;
  unreadNotifications: number;
  onSelectTab: (tab: WorkspaceTab) => void;
}

interface ServiceCardItem {
  key: string;
  tab?: WorkspaceTab;
  action?: 'translate';
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  featured?: boolean;
}

export const EcosystemHubDrawer: React.FC<EcosystemHubDrawerProps> = ({
  open,
  onClose,
  activeTab,
  currentUser,
  unreadNotifications,
  onSelectTab,
}) => {
  const {
    t,
    uiLanguage,
    textScale,
    highContrast,
    liveCaptionsEnabled,
    preferredTranslateLanguage,
    voiceNavListening,
    voiceNavLastCommand,
    voiceNavSupported,
    ttsEngine,
    updatePreferences,
    toggleVoiceNav,
  } = useEcosystem();
  const { openMusicBrowser } = useMusicPlayer();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [query, setQuery] = useState('');

  // Quick Deep Translate inline panel
  const [translateOpen, setTranslateOpen] = useState(false);
  const [translateInput, setTranslateInput] = useState('');
  const [translateTarget, setTranslateTarget] = useState(preferredTranslateLanguage || 'te');
  const [translateOutput, setTranslateOutput] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  const coreServices: ServiceCardItem[] = [
    {
      key: 'deep-ai',
      tab: 'ai-studio',
      label: 'Deep AI',
      desc: 'Gemini AI chat, media generation & smart studio',
      icon: Sparkles,
      featured: true,
    },
    {
      key: 'deep-maps',
      tab: 'maps',
      label: 'Deep Maps',
      desc: 'Interactive 3D maps, places & route discovery',
      icon: MapPin,
      featured: true,
    },
    {
      key: 'deep-vault',
      tab: 'memory',
      label: 'Deep Vault',
      desc: 'Encrypted personal vault, starred messages & files',
      icon: Brain,
      featured: true,
    },
    {
      key: 'deep-events',
      tab: 'live',
      label: 'Deep Events',
      desc: 'Schedule meetups, webinars & live community sessions',
      icon: Calendar,
      featured: true,
    },
    {
      key: 'deep-communities',
      tab: 'communities',
      label: 'Deep Communities',
      desc: 'Private, family, friends & interest circles',
      icon: Layers,
      featured: true,
    },
    {
      key: 'deep-channels',
      tab: 'channels',
      label: 'Deep Channels',
      desc: 'Public creator, news & organization broadcasts',
      icon: Globe,
      featured: true,
    },
    {
      key: 'deep-creator',
      tab: 'creator',
      label: 'Deep Creator Studio',
      desc: 'Photo editor, AI copywriter, hashtags & analytics',
      icon: Wand2,
      featured: true,
    },
    {
      key: 'deep-translate',
      action: 'translate',
      label: 'Deep Translate',
      desc: 'Instant multilingual translation across 12+ languages',
      icon: Languages,
      featured: true,
    },
    {
      key: 'deep-notes',
      tab: 'memory',
      label: 'Deep Notes',
      desc: 'Personal notes, saved items & knowledge archive',
      icon: NotebookPen,
      featured: true,
    },
    {
      key: 'deep-live',
      tab: 'live',
      label: 'Deep Live',
      desc: 'Audio rooms, video stages & real-time captions',
      icon: Radio,
      featured: true,
    },
    {
      key: 'deep-settings',
      tab: 'security',
      label: 'Deep Settings',
      desc: 'Account privacy, 2FA, E2EE keys & preferences',
      icon: Settings,
      featured: true,
    },
  ];

  const workspaceShortcuts: ServiceCardItem[] = [
    { key: 'home', tab: 'feed', label: t('nav.feed'), desc: 'Posts, stories & personalized feed', icon: Home },
    { key: 'chats', tab: 'messages', label: t('nav.messages'), desc: 'E2EE direct & group conversations', icon: MessageSquare },
    { key: 'explore', tab: 'discover', label: 'Explore', desc: 'People, hashtags, reels & events', icon: Compass },
    { key: 'reels', tab: 'reels', label: t('nav.reels'), desc: 'Vertical short-video feed', icon: Film },
    { key: 'deep-id', tab: 'deep-id', label: t('nav.deepId'), desc: 'QR profile card & identity badge', icon: QrCode },
    { key: 'calls', tab: 'calls', label: t('nav.calls'), desc: 'WebRTC voice & video call logs', icon: Phone },
    { key: 'updates', tab: 'updates', label: t('nav.updates'), desc: '24-hour status updates', icon: CircleDot },
    { key: 'contacts', tab: 'contacts', label: t('nav.contacts'), desc: 'People & contact directory', icon: Users },
    { key: 'spatial', tab: 'spatial-lab', label: '3D Spatial Lab', desc: 'Interactive Three.js spatial workspace', icon: Box },
    { key: 'notifications', tab: 'notifications', label: t('nav.notifications'), desc: 'Likes, mentions, invites & reminders', icon: Bell, badge: unreadNotifications },
    { key: 'profile', tab: 'profile', label: t('nav.profile'), desc: 'Your posts, reels, saved & QR card', icon: User },
    ...(currentUser.role === 'admin'
      ? [{ key: 'admin', tab: 'admin' as WorkspaceTab, label: t('nav.admin'), desc: 'Moderation, verifications & AI quota', icon: ShieldCheck }]
      : []),
  ];

  const q = query.trim().toLowerCase();
  const filterList = (list: ServiceCardItem[]) =>
    q
      ? list.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.desc.toLowerCase().includes(q) ||
            item.key.toLowerCase().includes(q),
        )
      : list;

  const visibleServices = filterList(coreServices);
  const visibleShortcuts = filterList(workspaceShortcuts);

  const handleRunTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!translateInput.trim()) return;
    setTranslating(true);
    setTranslateError(null);
    try {
      const res = await apiFetch<{ translatedText: string }>('/api/ai/translate', {
        method: 'POST',
        body: JSON.stringify({
          text: translateInput.trim(),
          targetLanguage: translateTarget,
        }),
      });
      setTranslateOutput(res.translatedText);
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslating(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="ecosystem-hub-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="More Services Launcher"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.08 : 0.18 }}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0.08 }
                : { type: 'spring', stiffness: 360, damping: 32 }
            }
            className="w-full sm:max-w-4xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] shadow-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="w-10 h-1 bg-[#DFDDD5] dark:bg-[#27272A] rounded-full mx-auto sm:hidden" />

        {/* Command Search Header */}
        <div className="flex items-center gap-3 pb-4 border-b border-[#DFDDD5] dark:border-[#27272A]">
          <Search className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Deep Services, tools, or settings..."
            className="flex-1 bg-transparent text-sm font-medium text-[#111318] dark:text-white placeholder:text-[#71717A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              onClose();
              openMusicBrowser();
            }}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F3EF] dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-[#111318] dark:text-white hover:border-[#1DB954] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Music2 className="w-3.5 h-3.5 text-[#1DB954]" />
            Spotify Music
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="min-h-[38px] min-w-[38px] rounded-lg border border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-center text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inline Deep Translate Quick Tool */}
        {translateOpen && (
          <div className="rounded-xl border border-[#2563EB]/40 dark:border-[#7C3AED]/50 bg-[#F4F3EF] dark:bg-[#18181D] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Languages className="w-4 h-4 text-[#2563EB] dark:text-[#818CF8]" />
                <h3 className="text-sm font-bold text-[#111318] dark:text-white">
                  Deep Translate
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTranslateOpen(false)}
                className="text-xs font-medium text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white cursor-pointer"
              >
                Hide
              </button>
            </div>
            <form onSubmit={handleRunTranslate} className="space-y-2.5">
              <textarea
                rows={2}
                value={translateInput}
                onChange={(e) => setTranslateInput(e.target.value)}
                placeholder="Type or paste any text to translate instantly..."
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] px-3 py-2 text-xs text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={translateTarget}
                  onChange={(e) => setTranslateTarget(e.target.value)}
                  className="rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] px-3 py-1.5 text-xs text-[#111318] dark:text-white"
                >
                  {TRANSLATE_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={translating || !translateInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#7C3AED] hover:opacity-95 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
                  {translating ? 'Translating...' : 'Translate'}
                </button>
              </div>
            </form>
            {translateError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{translateError}</p>
            )}
            {translateOutput && (
              <div className="rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-3 text-xs text-[#111318] dark:text-[#F4F4F5] whitespace-pre-wrap">
                {translateOutput}
              </div>
            )}
          </div>
        )}

        {/* Primary More Services Launcher */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-[#525763] dark:text-[#A1A1AA]">
            <span className="font-bold text-[#111318] dark:text-white">
              Deep Technologies Services
            </span>
            <span className="font-mono tabular-nums">{visibleServices.length} services</span>
          </div>

          {visibleServices.length === 0 && visibleShortcuts.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#525763] dark:text-[#A1A1AA]">
              No services match &quot;{query}&quot;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {visibleServices.map((item) => {
                const Icon = item.icon;
                const active = item.tab ? activeTab === item.tab : translateOpen;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.action === 'translate') {
                        setTranslateOpen(true);
                        return;
                      }
                      if (item.tab) {
                        onSelectTab(item.tab);
                        onClose();
                      }
                    }}
                    className={`min-h-[60px] p-3 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#2563EB] dark:border-[#7C3AED] bg-[#2563EB]/6 dark:bg-[#7C3AED]/12'
                        : 'border-[#DFDDD5] dark:border-[#27272A] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white'
                          : 'bg-[#F4F3EF] dark:bg-[#18181D] text-[#2563EB] dark:text-[#818CF8]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[#111318] dark:text-white truncate">
                        {item.label}
                      </span>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA] truncate mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Additional Workspace Destinations */}
        {visibleShortcuts.length > 0 && (
          <div className="space-y-2.5 pt-1 border-t border-[#DFDDD5] dark:border-[#27272A]">
            <div className="flex items-center justify-between text-xs text-[#525763] dark:text-[#A1A1AA] pt-2">
              <span className="font-semibold text-[#111318] dark:text-white">
                Workspace & Social
              </span>
              <span className="font-mono tabular-nums">{visibleShortcuts.length} destinations</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {visibleShortcuts.map((item) => {
                const Icon = item.icon;
                const active = item.tab === activeTab;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.tab) {
                        onSelectTab(item.tab);
                        onClose();
                      }
                    }}
                    className={`min-h-[46px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#2563EB] dark:border-[#7C3AED] bg-[#2563EB]/8 dark:bg-[#7C3AED]/15 text-[#2563EB] dark:text-white'
                        : 'border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-[#E4E4E7] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 text-[#2563EB] dark:text-[#818CF8]" />
                      <span className="text-xs font-semibold truncate">{item.label}</span>
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span className="text-[11px] font-mono font-semibold text-[#2563EB] dark:text-[#A78BFA] tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Deep Accessibility & Multilingual Quick Controls */}
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF] dark:bg-[#18181D] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
              <Accessibility className="w-4 h-4 text-[#2563EB] dark:text-[#818CF8]" />
              {t('a11y.title')} & Multilingual UI
            </h3>
            {voiceNavSupported && (
              <button
                type="button"
                onClick={toggleVoiceNav}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  voiceNavListening
                    ? 'bg-rose-600 text-white'
                    : 'bg-gradient-to-r from-[#2563EB] to-[#7C3AED] text-white'
                }`}
              >
                {voiceNavListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {voiceNavListening ? t('a11y.listening') : t('a11y.voiceNav')}
              </button>
            )}
          </div>

          {voiceNavLastCommand && (
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
              Last voice command:{' '}
              <strong className="text-[#111318] dark:text-white">{voiceNavLastCommand}</strong>
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#525763] dark:text-[#A1A1AA] mb-1.5">
                {t('a11y.uiLanguage')}
              </label>
              <div className="flex gap-1">
                {UI_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => void updatePreferences({ language: l.code as UiLanguageCode })}
                    className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      uiLanguage === l.code
                        ? 'bg-[#2563EB] dark:bg-[#7C3AED] text-white'
                        : 'bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-[#E4E4E7]'
                    }`}
                  >
                    {l.nativeLabel}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525763] dark:text-[#A1A1AA] mb-1.5">
                {t('a11y.textSize')}
              </label>
              <div className="flex gap-1">
                {(
                  [
                    { id: 'small', label: 'A-' },
                    { id: 'normal', label: 'A' },
                    { id: 'large', label: 'A+' },
                    { id: 'xlarge', label: 'A++' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void updatePreferences({ textScale: s.id as TextScaleOption })}
                    className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      textScale === s.id
                        ? 'bg-[#2563EB] dark:bg-[#7C3AED] text-white'
                        : 'bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-[#E4E4E7]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#525763] dark:text-[#A1A1AA] mb-1.5">
                {t('a11y.ttsEngine')}
              </label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => void updatePreferences({ ttsEngine: 'browser' })}
                  className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    ttsEngine === 'browser'
                      ? 'bg-[#2563EB] dark:bg-[#7C3AED] text-white'
                      : 'bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-[#E4E4E7]'
                  }`}
                >
                  Free Instant
                </button>
                <button
                  type="button"
                  onClick={() => void updatePreferences({ ttsEngine: 'gemini' })}
                  className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    ttsEngine === 'gemini'
                      ? 'bg-[#2563EB] dark:bg-[#7C3AED] text-white'
                      : 'bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-[#E4E4E7]'
                  }`}
                >
                  Gemini TTS
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-xs text-[#111318] dark:text-[#E4E4E7]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={highContrast}
                onChange={(e) => void updatePreferences({ highContrast: e.target.checked })}
                className="accent-[#2563EB]"
              />
              {t('a11y.highContrast')}
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={liveCaptionsEnabled}
                onChange={(e) => void updatePreferences({ liveCaptionsEnabled: e.target.checked })}
                className="accent-[#2563EB]"
              />
              <Subtitles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#818CF8]" />
              {t('a11y.liveCaptions')} (Calls & Deep Live)
            </label>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
