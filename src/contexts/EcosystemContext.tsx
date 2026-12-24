import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import {
  loadUserSettingsFromFirestore,
  saveUserSettingsToFirestore,
} from '../lib/firebase.ts';
import {
  normalizeUiLanguage,
  translateUi,
  type UiLanguageCode,
} from '../lib/i18n.ts';
import {
  isSpeechRecognitionSupported,
  speakTextHybrid,
  startBrowserSpeechRecognition,
  stopAllSpeechPlayback,
} from '../lib/speech.ts';
import {
  ACCENT_COLOR_TOKENS,
  DEFAULT_USER_EXTENDED_SETTINGS,
  type UserExtendedSettings,
} from '../types/settings.ts';
import type { UserProfile, WorkspaceTab } from '../types/deepconnect.ts';

export type TextScaleOption = 'small' | 'normal' | 'large' | 'xlarge';

interface EcosystemContextValue {
  uiLanguage: UiLanguageCode;
  t: (key: string, fallback?: string) => string;
  textScale: TextScaleOption;
  highContrast: boolean;
  reducedMotion: boolean;
  liveCaptionsEnabled: boolean;
  voiceNavListening: boolean;
  voiceNavLastCommand: string;
  voiceNavSupported: boolean;
  ttsEngine: 'browser' | 'gemini';
  preferredTranslateLanguage: string;
  autoTranslateChats: boolean;
  isSpeaking: boolean;
  userSettings: UserExtendedSettings;
  settingsLoaded: boolean;
  updateUserSettings: (patch: Partial<UserExtendedSettings>) => Promise<UserExtendedSettings>;
  updatePreferences: (patch: {
    language?: UiLanguageCode;
    textScale?: TextScaleOption;
    highContrast?: boolean;
    reducedMotion?: boolean;
    liveCaptionsEnabled?: boolean;
    voiceNavEnabled?: boolean;
    ttsEngine?: 'browser' | 'gemini';
    preferredTranslateLanguage?: string;
    autoTranslateChats?: boolean;
    spamShieldEnabled?: boolean;
  }) => Promise<void>;
  toggleVoiceNav: () => void;
  speakText: (text: string, langOverride?: string) => Promise<string | null>;
  stopSpeaking: () => void;
}

const EcosystemContext = createContext<EcosystemContextValue | null>(null);

interface EcosystemProviderProps {
  currentUser: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onNavigateTab: (tab: WorkspaceTab) => void;
  onSetTheme?: (next: 'light' | 'dark' | 'system') => void;
  children: React.ReactNode;
}

export const EcosystemProvider: React.FC<EcosystemProviderProps> = ({
  currentUser,
  onUserUpdated,
  onNavigateTab,
  onSetTheme,
  children,
}) => {
  const [uiLanguage, setUiLanguage] = useState<UiLanguageCode>(() =>
    normalizeUiLanguage(currentUser.language),
  );
  const [textScale, setTextScale] = useState<TextScaleOption>(
    (currentUser.textScale as TextScaleOption) || 'normal',
  );
  const [highContrast, setHighContrast] = useState<boolean>(Boolean(currentUser.highContrast));
  const [reducedMotion, setReducedMotion] = useState<boolean>(Boolean(currentUser.reducedMotion));
  const [liveCaptionsEnabled, setLiveCaptionsEnabled] = useState<boolean>(
    Boolean(currentUser.liveCaptionsEnabled),
  );
  const [ttsEngine, setTtsEngine] = useState<'browser' | 'gemini'>(
    currentUser.ttsEngine === 'gemini' ? 'gemini' : 'browser',
  );
  const [preferredTranslateLanguage, setPreferredTranslateLanguage] = useState<string>(
    currentUser.preferredTranslateLanguage || 'en',
  );
  const [autoTranslateChats, setAutoTranslateChats] = useState<boolean>(
    Boolean(currentUser.autoTranslateChats),
  );

  const [userSettings, setUserSettings] = useState<UserExtendedSettings>(() => ({
    ...DEFAULT_USER_EXTENDED_SETTINGS,
    themeMode:
      currentUser.themePreference === 'dark' ||
      currentUser.themePreference === 'light' ||
      currentUser.themePreference === 'system'
        ? currentUser.themePreference
        : 'light',
  }));
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const [voiceNavListening, setVoiceNavListening] = useState(false);
  const [voiceNavLastCommand, setVoiceNavLastCommand] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const stopVoiceNavRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setUiLanguage(normalizeUiLanguage(currentUser.language));
    setTextScale((currentUser.textScale as TextScaleOption) || 'normal');
    setHighContrast(Boolean(currentUser.highContrast));
    setReducedMotion(Boolean(currentUser.reducedMotion));
    setLiveCaptionsEnabled(Boolean(currentUser.liveCaptionsEnabled));
    setTtsEngine(currentUser.ttsEngine === 'gemini' ? 'gemini' : 'browser');
    setPreferredTranslateLanguage(currentUser.preferredTranslateLanguage || 'en');
    setAutoTranslateChats(Boolean(currentUser.autoTranslateChats));
  }, [
    currentUser.language,
    currentUser.textScale,
    currentUser.highContrast,
    currentUser.reducedMotion,
    currentUser.liveCaptionsEnabled,
    currentUser.ttsEngine,
    currentUser.preferredTranslateLanguage,
    currentUser.autoTranslateChats,
  ]);

  // Hydrate extended user settings from PostgreSQL backend + Firestore cloud sync on login
  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      try {
        const [serverRes, firestoreRes] = await Promise.all([
          apiFetch<{ settings: UserExtendedSettings }>('/api/me/settings').catch(() => null),
          loadUserSettingsFromFirestore().catch(() => null),
        ]);
        if (!active) return;
        const merged: UserExtendedSettings = {
          ...DEFAULT_USER_EXTENDED_SETTINGS,
          ...(firestoreRes || {}),
          ...(serverRes?.settings || {}),
        };
        setUserSettings(merged);
      } finally {
        if (active) setSettingsLoaded(true);
      }
    };
    void loadSettings();
    return () => {
      active = false;
    };
  }, [currentUser.id]);

  // Sync global accessibility, accent color, chat density & animation tokens onto <html>
  useEffect(() => {
    const root = document.documentElement;
    const accentToken =
      ACCENT_COLOR_TOKENS[userSettings.accentColor] || ACCENT_COLOR_TOKENS['electric-blue'];
    root.style.setProperty('--dc-accent', accentToken.primary);
    root.style.setProperty('--dc-accent-2', accentToken.secondary);
    root.style.setProperty('--dc-glow', accentToken.glow);
    root.setAttribute('data-text-scale', textScale);
    root.setAttribute('data-chat-density', userSettings.chatDensity);
    root.setAttribute(
      'data-animation',
      reducedMotion ? 'reduced' : userSettings.animationPreference,
    );
    root.classList.toggle('high-contrast', highContrast);
    root.classList.toggle(
      'reduce-motion',
      reducedMotion || userSettings.animationPreference === 'reduced',
    );
    root.setAttribute('lang', uiLanguage);
  }, [
    textScale,
    highContrast,
    reducedMotion,
    uiLanguage,
    userSettings.accentColor,
    userSettings.chatDensity,
    userSettings.animationPreference,
  ]);

  const updateUserSettings = useCallback(
    async (patch: Partial<UserExtendedSettings>): Promise<UserExtendedSettings> => {
      let optimisticNext: UserExtendedSettings = {
        ...userSettings,
        ...patch,
      };
      setUserSettings((prev) => {
        optimisticNext = { ...prev, ...patch };
        return optimisticNext;
      });

      if (patch.themeMode && onSetTheme) {
        onSetTheme(patch.themeMode);
      }

      try {
        const res = await apiFetch<{ settings: UserExtendedSettings }>('/api/me/settings', {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        setUserSettings(res.settings);
        // Non-blocking Firestore cross-device sync for Firebase-authenticated users
        void saveUserSettingsToFirestore(res.settings);
        return res.settings;
      } catch (err) {
        console.error('Failed to persist extended settings:', err);
        return optimisticNext;
      }
    },
    [userSettings, onSetTheme],
  );

  const updatePreferences = useCallback(
    async (patch: {
      language?: UiLanguageCode;
      textScale?: TextScaleOption;
      highContrast?: boolean;
      reducedMotion?: boolean;
      liveCaptionsEnabled?: boolean;
      voiceNavEnabled?: boolean;
      ttsEngine?: 'browser' | 'gemini';
      preferredTranslateLanguage?: string;
      autoTranslateChats?: boolean;
      spamShieldEnabled?: boolean;
    }) => {
      if (patch.language) setUiLanguage(patch.language);
      if (patch.textScale) setTextScale(patch.textScale);
      if (patch.highContrast !== undefined) setHighContrast(patch.highContrast);
      if (patch.reducedMotion !== undefined) setReducedMotion(patch.reducedMotion);
      if (patch.liveCaptionsEnabled !== undefined) setLiveCaptionsEnabled(patch.liveCaptionsEnabled);
      if (patch.ttsEngine) setTtsEngine(patch.ttsEngine);
      if (patch.preferredTranslateLanguage) {
        setPreferredTranslateLanguage(patch.preferredTranslateLanguage);
      }
      if (patch.autoTranslateChats !== undefined) setAutoTranslateChats(patch.autoTranslateChats);

      try {
        const res = await apiFetch<{ user: UserProfile }>('/api/me', {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        onUserUpdated(res.user);
      } catch (err) {
        console.error('Failed to persist accessibility/translate preferences:', err);
      }
    },
    [onUserUpdated],
  );

  const handleVoiceCommand = useCallback(
    (transcript: string) => {
      const cmd = transcript.toLowerCase().trim();
      setVoiceNavLastCommand(transcript);
      if (cmd.includes('message') || cmd.includes('chat') || cmd.includes('సందేశ') || cmd.includes('संदेश')) {
        onNavigateTab('messages');
      } else if (cmd.includes('live') || cmd.includes('audio room') || cmd.includes('meeting')) {
        onNavigateTab('live');
      } else if (cmd.includes('memory') || cmd.includes('vault') || cmd.includes('saved')) {
        onNavigateTab('memory');
      } else if (cmd.includes('creator') || cmd.includes('photo editor') || cmd.includes('analytics')) {
        onNavigateTab('creator');
      } else if (cmd.includes('deep id') || cmd.includes('qr') || cmd.includes('verify')) {
        onNavigateTab('deep-id');
      } else if (cmd.includes('universe') || cmd.includes('discover') || cmd.includes('explore')) {
        onNavigateTab('discover');
      } else if (cmd.includes('circle') || cmd.includes('communit') || cmd.includes('family')) {
        onNavigateTab('communities');
      } else if (cmd.includes('channel')) {
        onNavigateTab('channels');
      } else if (cmd.includes('reel') || cmd.includes('short video')) {
        onNavigateTab('reels');
      } else if (cmd.includes('map')) {
        onNavigateTab('maps');
      } else if (cmd.includes('ai') || cmd.includes('assistant')) {
        onNavigateTab('ai-studio');
      } else if (cmd.includes('security') || cmd.includes('privacy') || cmd.includes('settings')) {
        onNavigateTab('security');
      } else if (cmd.includes('feed') || cmd.includes('home')) {
        onNavigateTab('feed');
      } else if (cmd.includes('dark mode')) {
        onSetTheme?.('dark');
      } else if (cmd.includes('light mode')) {
        onSetTheme?.('light');
      } else if (cmd.includes('larger text') || cmd.includes('increase text')) {
        void updatePreferences({ textScale: 'large' });
      } else if (cmd.includes('normal text') || cmd.includes('reset text')) {
        void updatePreferences({ textScale: 'normal' });
      }
    },
    [onNavigateTab, onSetTheme, updatePreferences],
  );

  const toggleVoiceNav = useCallback(() => {
    if (voiceNavListening) {
      stopVoiceNavRef.current?.();
      stopVoiceNavRef.current = null;
      setVoiceNavListening(false);
      return;
    }
    const stop = startBrowserSpeechRecognition({
      lang: uiLanguage,
      continuous: true,
      interimResults: false,
      onTranscript: (text, isFinal) => {
        if (isFinal) handleVoiceCommand(text);
      },
      onError: (msg) => {
        setVoiceNavLastCommand(msg);
        setVoiceNavListening(false);
      },
      onEnd: () => {
        setVoiceNavListening(false);
      },
    });
    if (stop) {
      stopVoiceNavRef.current = stop;
      setVoiceNavListening(true);
      setVoiceNavLastCommand('');
    }
  }, [voiceNavListening, uiLanguage, handleVoiceCommand]);

  useEffect(() => {
    return () => {
      stopVoiceNavRef.current?.();
      stopAllSpeechPlayback();
    };
  }, []);

  const speakText = useCallback(
    async (text: string, langOverride?: string): Promise<string | null> => {
      const result = await speakTextHybrid({
        text,
        lang: langOverride || uiLanguage,
        engine: ttsEngine,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      });
      return result.error || null;
    },
    [ttsEngine, uiLanguage],
  );

  const stopSpeaking = useCallback(() => {
    stopAllSpeechPlayback();
    setIsSpeaking(false);
  }, []);

  const t = useCallback(
    (key: string, fallback?: string) => translateUi(uiLanguage, key, fallback),
    [uiLanguage],
  );

  const value = useMemo<EcosystemContextValue>(
    () => ({
      uiLanguage,
      t,
      textScale,
      highContrast,
      reducedMotion,
      liveCaptionsEnabled,
      voiceNavListening,
      voiceNavLastCommand,
      voiceNavSupported: isSpeechRecognitionSupported(),
      ttsEngine,
      preferredTranslateLanguage,
      autoTranslateChats,
      isSpeaking,
      userSettings,
      settingsLoaded,
      updateUserSettings,
      updatePreferences,
      toggleVoiceNav,
      speakText,
      stopSpeaking,
    }),
    [
      uiLanguage,
      t,
      textScale,
      highContrast,
      reducedMotion,
      liveCaptionsEnabled,
      voiceNavListening,
      voiceNavLastCommand,
      ttsEngine,
      preferredTranslateLanguage,
      autoTranslateChats,
      isSpeaking,
      userSettings,
      settingsLoaded,
      updateUserSettings,
      updatePreferences,
      toggleVoiceNav,
      speakText,
      stopSpeaking,
    ],
  );

  return <EcosystemContext.Provider value={value}>{children}</EcosystemContext.Provider>;
};

export function useEcosystem(): EcosystemContextValue {
  const ctx = useContext(EcosystemContext);
  if (!ctx) {
    throw new Error('useEcosystem must be used inside EcosystemProvider');
  }
  return ctx;
}
