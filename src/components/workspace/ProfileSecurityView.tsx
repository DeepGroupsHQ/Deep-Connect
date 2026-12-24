import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Accessibility,
  AlertTriangle,
  Archive,
  ArrowLeft,
  BadgeCheck,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Cpu,
  Download,
  Eye,
  HardDrive,
  HelpCircle,
  Info,
  KeyRound,
  Laptop,
  Languages,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Moon,
  Palette,
  Phone,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  User,
  UserCheck,
  UserMinus,
  Volume2,
  X,
} from 'lucide-react';
import { UserAvatar } from '../BrandLogo.tsx';
import {
  apiFetch,
  apiUpload,
  formatFileSize,
  formatRelativeTime,
} from '../../lib/api.ts';
import {
  auth,
  saveUserSettingsToFirestore,
} from '../../lib/firebase.ts';
import {
  CHAT_WALLPAPERS,
  NOTIFICATION_SOUNDS,
  playNotificationSound,
} from '../../lib/sounds.ts';
import { TRANSLATE_LANGUAGES, UI_LANGUAGES, type UiLanguageCode } from '../../lib/i18n.ts';
import { useEcosystem, type TextScaleOption } from '../../contexts/EcosystemContext.tsx';
import {
  ACCENT_COLOR_TOKENS,
  SETTINGS_SEARCH_INDEX,
  type AccentColorPreset,
  type AnimationPreferenceMode,
  type ChatDensityMode,
  type ChatThemePreset,
  type LastSeenVisibilityMode,
  type LocationSharingMode,
  type MediaAutoDownloadMode,
  type SettingsCategoryId,
  type ThemeModePreference,
} from '../../types/settings.ts';
import type {
  AiQuotaStatus,
  BlockedEntry,
  DirectoryUser,
  PublicRoute,
  SpamCheckResult,
  StorageUsageSummary,
  UserProfile,
  UserSessionItem,
} from '../../types/deepconnect.ts';
import {
  AboutDeepConnectSubpage,
  HelpSupportSubpage,
} from './settings/SettingsSupportAndAbout.tsx';

interface ProfileSecurityViewProps {
  mode: 'profile' | 'security';
  currentUser: UserProfile;
  theme: 'light' | 'dark';
  themeMode?: ThemeModePreference;
  onToggleTheme: () => void;
  onSetThemeMode?: (mode: ThemeModePreference) => void;
  verificationCodePreview: string | null;
  onUserUpdated: (user: UserProfile) => void;
  onVerificationCodeIssued: (code: string | null) => void;
  onAccountDeleted: () => void;
  onVisitPublicPage?: (route: PublicRoute) => void;
  myKeyFingerprint: string | null;
  keyMismatchWithServer: boolean;
  onSaveKeyBackup: (passphrase: string) => Promise<void>;
  onRestoreKeyBackup: (passphrase: string) => Promise<void>;
  onRegenerateIdentityKey: () => Promise<void>;
  archivedChatsCount?: number;
  onOpenArchivedChats?: () => void;
}

interface CategoryMeta {
  id: SettingsCategoryId;
  title: string;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const SETTINGS_CATEGORIES: CategoryMeta[] = [
  {
    id: 'account',
    title: 'Account Settings',
    summary: 'Personal info, username, email, mobile number, password, Deep ID verification, deactivation',
    icon: User,
    accentClass: 'from-[#0866FF] to-[#3B82F6]',
  },
  {
    id: 'privacy',
    title: 'Privacy Settings',
    summary: 'Private account, last seen, online status, read receipts, blocked & restricted accounts, location',
    icon: Eye,
    accentClass: 'from-[#6428E8] to-[#8B5CF6]',
  },
  {
    id: 'security',
    title: 'Security Settings',
    summary: 'Two-factor PIN, active sessions, linked devices, login alerts, E2EE keys & spam shield',
    icon: ShieldCheck,
    accentClass: 'from-[#0866FF] to-[#6428E8]',
  },
  {
    id: 'chat',
    title: 'Chat Settings',
    summary: 'Wallpaper, chat theme, Enter key, media auto-download, archived chats & disappearing timer',
    icon: MessageSquare,
    accentClass: 'from-[#0EA5E9] to-[#0866FF]',
  },
  {
    id: 'notifications',
    title: 'Notifications',
    summary: 'Browser push, messages, calls, likes, followers, communities, channels, email & sounds',
    icon: Bell,
    accentClass: 'from-[#7C3AED] to-[#EC4899]',
  },
  {
    id: 'appearance',
    title: 'Appearance',
    summary: 'Light, Dark & System Default mode, accent colors, font size, chat density & animations',
    icon: Palette,
    accentClass: 'from-[#4F46E5] to-[#0866FF]',
  },
  {
    id: 'storage',
    title: 'Data & Storage',
    summary: 'Storage usage breakdown, media quality, clear cache, JSON export & cloud backup',
    icon: HardDrive,
    accentClass: 'from-[#0D9488] to-[#0866FF]',
  },
  {
    id: 'accessibility',
    title: 'Accessibility',
    summary: 'Reduce motion, text size, screen reader, Hybrid TTS, live captions, voice nav & high contrast',
    icon: Accessibility,
    accentClass: 'from-[#6428E8] to-[#0EA5E9]',
  },
  {
    id: 'support',
    title: 'Help & Support',
    summary: 'Help center, FAQs, contact deepgroupshq@gmail.com, report a problem & send feedback',
    icon: HelpCircle,
    accentClass: 'from-[#2563EB] to-[#6428E8]',
  },
  {
    id: 'about',
    title: 'About Deep Connect',
    summary: 'App version v2.6.0, About Us, Privacy Policy, Terms, Community Guidelines & licenses',
    icon: Info,
    accentClass: 'from-[#07152F] to-[#0866FF]',
  },
];

const CHAT_THEME_OPTIONS: Array<{ id: ChatThemePreset; label: string; preview: string }> = [
  { id: 'default', label: 'Deep Gradient', preview: 'from-[#0866FF] to-[#6428E8]' },
  { id: 'electric-blue', label: 'Electric Blue', preview: 'from-[#0866FF] to-[#2563EB]' },
  { id: 'royal-purple', label: 'Royal Purple', preview: 'from-[#6428E8] to-[#9333EA]' },
  { id: 'deep-navy', label: 'Deep Navy', preview: 'from-[#07152F] to-[#1E3A8A]' },
  { id: 'emerald', label: 'Emerald Signal', preview: 'from-[#059669] to-[#0D9488]' },
];

export const ProfileSecurityView: React.FC<ProfileSecurityViewProps> = ({
  currentUser,
  theme,
  themeMode,
  onToggleTheme,
  onSetThemeMode,
  verificationCodePreview,
  onUserUpdated,
  onVerificationCodeIssued,
  onAccountDeleted,
  onVisitPublicPage,
  myKeyFingerprint,
  keyMismatchWithServer,
  onSaveKeyBackup,
  onRestoreKeyBackup,
  onRegenerateIdentityKey,
  archivedChatsCount = 0,
  onOpenArchivedChats,
}) => {
  const ecosystem = useEcosystem();
  const { userSettings, updateUserSettings } = ecosystem;
  const prefersReducedMotion = Boolean(useReducedMotion());
  const effectiveThemeMode: ThemeModePreference =
    themeMode || userSettings.themeMode || theme;

  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingIndicator, setSavingIndicator] = useState<string | null>(null);

  // Account fields
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [bio, setBio] = useState(currentUser.bio);
  const [website, setWebsite] = useState(currentUser.website ?? '');
  const [locationLabel, setLocationLabel] = useState(currentUser.locationLabel ?? '');
  const [phoneNumber, setPhoneNumber] = useState(currentUser.phoneNumber ?? '');
  const [presenceStatus, setPresenceStatus] = useState(currentUser.presenceStatus);
  const [language, setLanguage] = useState(currentUser.language || 'en');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Email verification
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOtherOnPassChange, setRevokeOtherOnPassChange] = useState(true);
  const [changingPassword, setChangingPassword] = useState(false);

  // Account verification (Deep ID)
  const [verifyNote, setVerifyNote] = useState('');
  const [requestingBadge, setRequestingBadge] = useState(false);

  // Deactivate & Delete account
  const [deactivateConfirmText, setDeactivateConfirmText] = useState('');
  const [deactivating, setDeactivating] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Privacy: Blocked, Restricted, Location permissions
  const [blockedList, setBlockedList] = useState<BlockedEntry[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [restrictSearch, setRestrictSearch] = useState('');
  const [geoPermissionState, setGeoPermissionState] = useState<
    'unknown' | 'granted' | 'denied' | 'prompt' | 'unavailable'
  >('unknown');

  // Security: 2FA, Sessions, Linked Devices, E2EE, Spam Shield
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [twoFactorPin, setTwoFactorPin] = useState('');
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [e2eeBusy, setE2eeBusy] = useState(false);
  const [spamText, setSpamText] = useState('');
  const [spamUseAi, setSpamUseAi] = useState(false);
  const [spamBusy, setSpamBusy] = useState(false);
  const [spamResult, setSpamResult] = useState<SpamCheckResult | null>(null);

  // Notifications: browser Push API status
  const [pushSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'Notification' in window,
  );
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );

  // Data & Storage
  const [storage, setStorage] = useState<StorageUsageSummary | null>(null);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [aiQuota, setAiQuota] = useState<AiQuotaStatus | null>(null);
  const [exportingData, setExportingData] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  useEffect(() => {
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setBio(currentUser.bio);
    setWebsite(currentUser.website ?? '');
    setLocationLabel(currentUser.locationLabel ?? '');
    setPhoneNumber(currentUser.phoneNumber ?? '');
    setPresenceStatus(currentUser.presenceStatus);
    setLanguage(currentUser.language || 'en');
  }, [currentUser]);

  // Live username availability check when edited
  useEffect(() => {
    const cleaned = username.trim().toLowerCase();
    if (!cleaned || cleaned === currentUser.username.toLowerCase()) {
      setUsernameStatus('idle');
      return;
    }
    if (!/^[a-z0-9._-]{3,30}$/.test(cleaned)) {
      setUsernameStatus('invalid');
      return;
    }
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ available: boolean }>(
          `/api/auth/check-username?username=${encodeURIComponent(cleaned)}`,
        );
        setUsernameStatus(res.available ? 'available' : 'taken');
      } catch {
        setUsernameStatus('idle');
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [username, currentUser.username]);

  // Load real subpage data on demand
  const loadBlockedAndDirectory = async () => {
    setLoadingBlocks(true);
    try {
      const [blocksRes, usersRes] = await Promise.all([
        apiFetch<{ blocked?: BlockedEntry[] }>('/api/blocks').catch(() => ({ blocked: [] })),
        apiFetch<{ users?: DirectoryUser[] }>('/api/users').catch(() => ({ users: [] })),
      ]);
      setBlockedList(Array.isArray(blocksRes?.blocked) ? blocksRes.blocked : []);
      setDirectoryUsers(Array.isArray(usersRes?.users) ? usersRes.users : []);
    } finally {
      setLoadingBlocks(false);
    }
  };

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const sessRes = await apiFetch<{ sessions?: UserSessionItem[] }>('/api/me/sessions');
      setSessions(Array.isArray(sessRes?.sessions) ? sessRes.sessions : []);
    } catch {
      // handled gracefully
    } finally {
      setLoadingSessions(false);
    }
  };

  const loadStorageAndAi = async () => {
    setLoadingStorage(true);
    try {
      const [storRes, aiRes] = await Promise.all([
        apiFetch<{ storage?: StorageUsageSummary }>('/api/me/storage').catch(() => null),
        apiFetch<AiQuotaStatus>('/api/ai/usage/me').catch(() => null),
      ]);
      if (storRes?.storage) setStorage(storRes.storage);
      if (aiRes) setAiQuota(aiRes);
    } finally {
      setLoadingStorage(false);
    }
  };

  const inspectGeolocationPermission = async () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoPermissionState('unavailable');
      return;
    }
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      try {
        const status = await navigator.permissions.query({
          name: 'geolocation' as PermissionName,
        });
        setGeoPermissionState(status.state as 'granted' | 'denied' | 'prompt');
      } catch {
        setGeoPermissionState('prompt');
      }
    } else {
      setGeoPermissionState('prompt');
    }
  };

  useEffect(() => {
    setNotice(null);
    setError(null);
    if (activeCategory === 'account' || activeCategory === 'security') {
      void loadSessions();
    }
    if (activeCategory === 'privacy') {
      void loadBlockedAndDirectory();
      void inspectGeolocationPermission();
    }
    if (activeCategory === 'storage') {
      void loadStorageAndAi();
    }
  }, [activeCategory]);

  // Auto-scroll highlighted setting into view when navigating from search
  useEffect(() => {
    if (!highlightId || !activeCategory) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`setting-${highlightId}`);
      if (el) el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [highlightId, activeCategory, prefersReducedMotion]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return SETTINGS_SEARCH_INDEX.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) ||
        entry.categoryTitle.toLowerCase().includes(q) ||
        entry.keywords.toLowerCase().includes(q),
    ).slice(0, 12);
  }, [searchQuery]);

  const flashSaved = (label = 'Saved') => {
    setSavingIndicator(label);
    window.setTimeout(() => setSavingIndicator(null), 1800);
  };

  const openCategory = (cat: SettingsCategoryId, itemHighlight?: string) => {
    setActiveCategory(cat);
    setHighlightId(itemHighlight ?? null);
    setSearchQuery('');
  };

  // Core profile & extended setting update helpers
  const handleProfilePatch = async (
    patch: Record<string, boolean | string>,
    successMsg = 'Setting saved.',
  ) => {
    setError(null);
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onUserUpdated(data.user);
      flashSaved(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save setting.');
    }
  };

  const handleExtendedPatch = async (
    patch: Partial<typeof userSettings>,
    successMsg = 'Preference saved.',
  ) => {
    setError(null);
    await updateUserSettings(patch);
    flashSaved(successMsg);
  };

  const handleSaveProfileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (usernameStatus === 'taken') {
      setError('That username is already taken. Please choose another.');
      return;
    }
    setSavingProfile(true);
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          username,
          bio,
          website,
          locationLabel,
          phoneNumber,
          presenceStatus,
          language,
        }),
      });
      onUserUpdated(data.user);
      setNotice('Personal information updated.');
      flashSaved('Profile saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    setError(null);
    setNotice(null);
    setUploadingAvatar(true);
    try {
      const form = new FormData();
      form.append('avatar', file);
      const data = await apiUpload<{ user: UserProfile }>('/api/me/avatar', form, 'POST');
      onUserUpdated(data.user);
      setNotice('Profile photo updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRequestVerification = async () => {
    setError(null);
    setNotice(null);
    try {
      const data = await apiFetch<{
        message: string;
        verificationCodePreview?: string;
      }>('/api/auth/request-verification', { method: 'POST' });
      onVerificationCodeIssued(data.verificationCodePreview ?? null);
      setNotice(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request verification code.');
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setVerifying(true);
    try {
      const data = await apiFetch<{ user: UserProfile; message: string }>(
        '/api/auth/verify-email',
        {
          method: 'POST',
          body: JSON.stringify({ code: verifyCode }),
        },
      );
      onUserUpdated(data.user);
      onVerificationCodeIssued(null);
      setVerifyCode('');
      setNotice(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setChangingPassword(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/me/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currentPassword || undefined,
          newPassword,
          revokeOtherSessions: revokeOtherOnPassChange,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setNotice(res.message || 'Password updated successfully.');
      void loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleRequestAccountBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestingBadge(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ user?: UserProfile; message?: string }>(
        '/api/deep-id/verification',
        {
          method: 'POST',
          body: JSON.stringify({ note: verifyNote.trim() || 'Deep Connect creator identity verification' }),
        },
      );
      if (res.user) onUserUpdated(res.user);
      setVerifyNote('');
      setNotice(res.message || 'Verification request submitted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit verification request.');
    } finally {
      setRequestingBadge(false);
    }
  };

  const handleDeactivateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (deactivateConfirmText !== 'DEACTIVATE') {
      setError('Type DEACTIVATE in all caps to temporarily deactivate your account.');
      return;
    }
    setDeactivating(true);
    try {
      await apiFetch('/api/me/deactivate', {
        method: 'POST',
        body: JSON.stringify({ confirmation: 'DEACTIVATE' }),
      });
      onAccountDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to deactivate account.');
      setDeactivating(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (deleteConfirmText !== 'DELETE') {
      setError('Type DELETE in all caps to confirm permanent account deletion.');
      return;
    }
    setDeleting(true);
    try {
      await apiFetch('/api/me', {
        method: 'DELETE',
        body: JSON.stringify({
          confirmation: deleteConfirmText,
          password: deletePassword || undefined,
        }),
      });
      onAccountDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeleting(false);
    }
  };

  const handleUnblock = async (userId: number) => {
    try {
      await apiFetch(`/api/blocks/${userId}`, { method: 'DELETE' });
      setBlockedList((prev) => prev.filter((b) => b.user.id !== userId));
      setNotice('Account unblocked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unblock account.');
    }
  };

  const handleToggleRestricted = async (userId: number) => {
    const exists = userSettings.restrictedUserIds.includes(userId);
    const next = exists
      ? userSettings.restrictedUserIds.filter((id) => id !== userId)
      : [...userSettings.restrictedUserIds, userId];
    await handleExtendedPatch(
      { restrictedUserIds: next },
      exists ? 'Removed from restricted accounts.' : 'Account restricted.',
    );
  };

  const handleRequestLocationCheck = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoPermissionState('unavailable');
      setError('Browser geolocation is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        setGeoPermissionState('granted');
        setNotice('Browser location permission is granted.');
      },
      () => {
        setGeoPermissionState('denied');
        setError('Location permission denied or unavailable in browser settings.');
      },
      { timeout: 6000 },
    );
  };

  const handleEnableDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setTwoFactorBusy(true);
    try {
      const endpoint = currentUser.twoFactorEnabled
        ? '/api/me/2fa/disable'
        : '/api/me/2fa/enable';
      const data = await apiFetch<{ user: UserProfile; message: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ pin: twoFactorPin }),
      });
      onUserUpdated(data.user);
      setTwoFactorPin('');
      setNotice(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update two-factor PIN.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: number) => {
    try {
      await apiFetch(`/api/me/sessions/${sessionId}`, { method: 'DELETE' });
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId ? { ...s, revokedAt: new Date().toISOString() } : s,
        ),
      );
      flashSaved('Session revoked');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke session.');
    }
  };

  const handleRevokeAllOtherSessions = async () => {
    const others = sessions.filter((s) => !s.revokedAt && !s.isCurrent);
    if (others.length === 0) {
      setNotice('No other active sessions to sign out.');
      return;
    }
    await Promise.all(
      others.map((s) =>
        apiFetch(`/api/me/sessions/${s.id}`, { method: 'DELETE' }).catch(() => {}),
      ),
    );
    await loadSessions();
    setNotice(`Signed out ${others.length} other active session${others.length > 1 ? 's' : ''}.`);
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (backupPassphrase.length < 10) {
      setError('Recovery passphrase must be at least 10 characters long.');
      return;
    }
    setE2eeBusy(true);
    try {
      await onSaveKeyBackup(backupPassphrase);
      setBackupPassphrase('');
      setNotice('Encrypted E2EE key backup created locally with PBKDF2-SHA256.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save encrypted backup.');
    } finally {
      setE2eeBusy(false);
    }
  };

  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setE2eeBusy(true);
    try {
      await onRestoreKeyBackup(restorePassphrase);
      setRestorePassphrase('');
      setNotice('Identity private key decrypted and restored to this browser.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore key backup.');
    } finally {
      setE2eeBusy(false);
    }
  };

  const handleRegenerateKeys = async () => {
    setError(null);
    setNotice(null);
    setE2eeBusy(true);
    try {
      await onRegenerateIdentityKey();
      setNotice('New RSA-OAEP-2048 identity key pair generated and published.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to regenerate encryption key.');
    } finally {
      setE2eeBusy(false);
    }
  };

  const handleRunSpamScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spamText.trim()) return;
    setSpamBusy(true);
    setError(null);
    try {
      const res = await apiFetch<SpamCheckResult>('/api/security/spam-check', {
        method: 'POST',
        body: JSON.stringify({
          content: spamText.trim(),
          sourceType: 'manual_scan',
          useAi: spamUseAi,
        }),
      });
      setSpamResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spam scan failed.');
    } finally {
      setSpamBusy(false);
    }
  };

  const handleTogglePushNotifications = async () => {
    if (!pushSupported) {
      setError('Browser Push Notifications are unavailable in this environment.');
      return;
    }
    const nextEnabled = !userSettings.pushNotificationsEnabled;
    if (nextEnabled) {
      try {
        const perm = await Notification.requestPermission();
        setPushPermission(perm);
        if (perm !== 'granted') {
          localStorage.setItem('dc_browser_push', '0');
          await handleExtendedPatch({ pushNotificationsEnabled: false }, 'Push blocked');
          setError('Notification permission was not granted by your browser.');
          return;
        }
        localStorage.setItem('dc_browser_push', '1');
        await handleExtendedPatch({ pushNotificationsEnabled: true }, 'Push enabled');
      } catch {
        setError('Unable to request browser notification permission.');
      }
    } else {
      localStorage.setItem('dc_browser_push', '0');
      await handleExtendedPatch({ pushNotificationsEnabled: false }, 'Push disabled');
    }
  };

  const handleSendTestPush = () => {
    if (!pushSupported || Notification.permission !== 'granted') return;
    try {
      new Notification('Deep Connect', {
        body: 'Push notifications are active and working on this device.',
      });
      playNotificationSound(currentUser.notificationSound || 'chime');
      flashSaved('Test notification sent');
    } catch {
      setError('Browser prevented displaying the test notification.');
    }
  };

  const handleSetThemeChoice = async (modeChoice: ThemeModePreference) => {
    if (onSetThemeMode) {
      onSetThemeMode(modeChoice);
    } else if (
      (modeChoice === 'dark' && theme !== 'dark') ||
      (modeChoice === 'light' && theme !== 'light')
    ) {
      onToggleTheme();
    }
    await handleExtendedPatch({ themeMode: modeChoice }, `Theme: ${modeChoice}`);
  };

  const handleClearCache = () => {
    setClearingCache(true);
    try {
      const protectedKeys = new Set([
        'dc_session_token',
        'deepconnect_token',
        'dc_theme',
        'dc_browser_push',
        'dc_welcome_seen',
        'dc_onboarding_seen',
      ]);
      let bytesCleared = 0;
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (protectedKeys.has(k) || k.startsWith('dc_e2ee_') || k.startsWith('firebase:')) {
          continue;
        }
        const v = localStorage.getItem(k) || '';
        bytesCleared += (k.length + v.length) * 2;
        toRemove.push(k);
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const k = sessionStorage.key(i);
        if (k) {
          const v = sessionStorage.getItem(k) || '';
          bytesCleared += (k.length + v.length) * 2;
        }
      }
      sessionStorage.clear();
      setNotice(
        `Local cache cleared safely (${formatFileSize(bytesCleared)} freed). Your session and E2EE keys remain intact.`,
      );
    } finally {
      setClearingCache(false);
    }
  };

  const handleExportMyData = async () => {
    setExportingData(true);
    setError(null);
    setNotice(null);
    try {
      const payload = await apiFetch<Record<string, unknown>>('/api/me/export-data');
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `deep-connect-data-export-${currentUser.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('Personal account data archive downloaded as JSON.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export account data.');
    } finally {
      setExportingData(false);
    }
  };

  const handleManualCloudSync = async () => {
    setSyncingCloud(true);
    setError(null);
    setNotice(null);
    try {
      await updateUserSettings(userSettings);
      const syncedFirestore = await saveUserSettingsToFirestore(userSettings);
      setNotice(
        syncedFirestore
          ? 'Settings synced to PostgreSQL and Firebase Cloud Firestore.'
          : 'Settings saved to PostgreSQL. Sign in with Firebase Auth to mirror preferences across devices via Firestore.',
      );
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleToggleAiFeature = async (featureKey: string, enabled: boolean) => {
    setError(null);
    try {
      await apiFetch('/api/ai/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ [featureKey]: enabled }),
      });
      await loadStorageAndAi();
      flashSaved('AI preference saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update AI feature preference.');
    }
  };

  const SwitchButton: React.FC<{
    checked: boolean;
    onClick: () => void;
    label: string;
    disabled?: boolean;
  }> = ({ checked, onClick, label, disabled }) => (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        checked
          ? 'dc-accent-bg'
          : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5 ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );

  const activeCategoryMeta = SETTINGS_CATEGORIES.find((c) => c.id === activeCategory) || null;
  const activeSessions = sessions.filter((s) => !s.revokedAt);
  const linkedDeviceSessions = activeSessions.filter((s) => s.isQrLinked);
  const filteredRestrictCandidates = useMemo(() => {
    const q = restrictSearch.trim().toLowerCase();
    return directoryUsers
      .filter((u) => u.id !== currentUser.id)
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [directoryUsers, restrictSearch, currentUser.id]);

  const restrictedProfiles = useMemo(() => {
    const idSet = new Set(userSettings.restrictedUserIds);
    return directoryUsers.filter((u) => idSet.has(u.id));
  }, [directoryUsers, userSettings.restrictedUserIds]);

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#09090B] p-4 sm:p-6 lg:p-8">
      <div className="max-w-4xl mx-auto space-y-6 pb-12">
        {/* Top Bar: Hub Header OR Sticky Subpage Back Navigation */}
        {activeCategoryMeta ? (
          <div className="sticky top-0 z-10 -mx-4 px-4 sm:-mx-6 sm:px-6 py-3 bg-[#F4F3EF]/95 dark:bg-[#09090B]/95 backdrop-blur-md border-b border-[#DFDDD5]/80 dark:border-[#27272A]/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActiveCategory(null);
                  setHighlightId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-xs font-semibold text-[#111318] dark:text-white hover:border-[#0866FF]/60 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#111318] dark:text-white truncate">
                  {activeCategoryMeta.title}
                </h2>
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA] truncate">
                  Settings &amp; Privacy · Deep Connect
                </p>
              </div>
            </div>
            {savingIndicator && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savingIndicator}
              </span>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-white">
                  Settings &amp; Privacy
                </h1>
                <p className="text-sm text-[#525763] dark:text-[#A1A1AA]">
                  Every account, privacy, security, chat, notification, and accessibility control in one place.
                </p>
              </div>

              {/* Compact identity card jumping into Account Settings */}
              <button
                type="button"
                onClick={() => openCategory('account')}
                className="dc-glow-card flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-left cursor-pointer shrink-0"
              >
                <UserAvatar
                  name={currentUser.displayName}
                  avatarUrl={currentUser.avatarUrl}
                  size="sm"
                  presence={currentUser.presenceStatus}
                  showPresence
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#111318] dark:text-white truncate max-w-[160px]">
                    {currentUser.displayName}
                  </p>
                  <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] truncate max-w-[160px]">
                    @{currentUser.username}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA]" />
              </button>
            </div>

            {/* Live Search Bar across all 10 categories */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any setting (e.g. password, 2FA, wallpaper, dark mode, cache, support)..."
                aria-label="Search all settings"
                className="w-full pl-11 pr-10 py-3 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-sm text-[#111318] dark:text-white placeholder:text-[#525763]/70 dark:placeholder:text-[#A1A1AA]/70 focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear settings search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#525763] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {searchQuery.trim() && (
                <div className="mt-2 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] shadow-lg overflow-hidden divide-y divide-[#DFDDD5]/60 dark:divide-[#27272A]">
                  {searchResults.length === 0 ? (
                    <div className="p-4 text-xs text-[#525763] dark:text-[#A1A1AA]">
                      No settings matched &ldquo;{searchQuery}&rdquo;. Try searching for password, privacy, theme, notifications, or support.
                    </div>
                  ) : (
                    searchResults.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        onClick={() => openCategory(hit.category, hit.id)}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#111318] dark:text-white">
                            {hit.label}
                          </p>
                          <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA]">
                            {hit.categoryTitle}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#0866FF]" />
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Global Error / Notice banners */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="p-0.5 hover:opacity-75 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-0.5 hover:opacity-75 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Content Area with Smooth Framer Motion Transitions */}
        <AnimatePresence mode="wait">
          {!activeCategory ? (
            <motion.div
              key="settings-overview"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -8 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.22 }}
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {SETTINGS_CATEGORIES.map((cat, index) => {
                const Icon = cat.icon;
                return (
                  <motion.button
                    key={cat.id}
                    type="button"
                    initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: prefersReducedMotion ? 0.06 : 0.22,
                      delay: prefersReducedMotion ? 0 : index * 0.025,
                    }}
                    whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                    onClick={() => openCategory(cat.id)}
                    className="dc-glow-card group rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 text-left flex items-start gap-4 cursor-pointer"
                  >
                    <div
                      className={`w-11 h-11 rounded-xl bg-gradient-to-br ${cat.accentClass} text-white flex items-center justify-center shrink-0 shadow-sm`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-[#60A5FA] transition-colors">
                          {cat.title}
                        </h3>
                        <ChevronRight className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA] group-hover:translate-x-0.5 transition-transform shrink-0" />
                      </div>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                        {cat.summary}
                      </p>
                    </div>
                  </motion.button>
                );
              })}
            </motion.div>
          ) : (
            <motion.div
              key={`settings-subpage-${activeCategory}`}
              initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -14 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.22 }}
              className="space-y-6"
            >
              {/* ============================================================
                  1. ACCOUNT SETTINGS
              ============================================================ */}
              {activeCategory === 'account' && (
                <div className="space-y-6">
                  {/* Avatar & Identity Header */}
                  <section
                    id="setting-personal-info"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-6 ${
                      highlightId === 'personal-info' || highlightId === 'username'
                        ? 'ring-2 ring-[#0866FF]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#DFDDD5]/70 dark:border-[#27272A]">
                      <div className="flex items-center gap-4">
                        <UserAvatar
                          name={currentUser.displayName}
                          avatarUrl={currentUser.avatarUrl}
                          size="xl"
                          presence={currentUser.presenceStatus}
                          showPresence
                        />
                        <div className="space-y-1">
                          <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white flex items-center gap-1.5">
                            {currentUser.displayName}
                            {(currentUser.isVerifiedBadge || currentUser.deepIdVerified) && (
                              <BadgeCheck className="w-4 h-4 text-[#0866FF]" />
                            )}
                          </h3>
                          <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                            @{currentUser.username} · {currentUser.email}
                          </p>
                        </div>
                      </div>
                      <div>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleAvatarUpload(file);
                          }}
                        />
                        <button
                          type="button"
                          disabled={uploadingAvatar}
                          onClick={() => avatarInputRef.current?.click()}
                          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#111318] dark:text-white border border-[#DFDDD5] dark:border-[#27272A] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] rounded-xl cursor-pointer"
                        >
                          <Camera className="w-4 h-4 text-[#0866FF]" />
                          {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
                        </button>
                      </div>
                    </div>

                    <form onSubmit={handleSaveProfileForm} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                            Display Name
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={60}
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                          />
                        </div>

                        <div id="setting-username" className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                              Username
                            </label>
                            {usernameStatus === 'checking' && (
                              <span className="text-[11px] text-[#525763]">Checking...</span>
                            )}
                            {usernameStatus === 'available' && (
                              <span className="text-[11px] font-semibold text-emerald-600">
                                Available
                              </span>
                            )}
                            {usernameStatus === 'taken' && (
                              <span className="text-[11px] font-semibold text-rose-600">
                                Already taken
                              </span>
                            )}
                            {usernameStatus === 'invalid' && (
                              <span className="text-[11px] font-semibold text-amber-600">
                                3-30 letters, numbers, . _ -
                              </span>
                            )}
                          </div>
                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={30}
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div id="setting-mobile-number" className="space-y-1.5">
                          <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                            Mobile Number
                          </label>
                          <input
                            type="tel"
                            maxLength={24}
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="+91 98765 43210"
                            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                            Location
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={locationLabel}
                            onChange={(e) => setLocationLabel(e.target.value)}
                            placeholder="Hyderabad, India"
                            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                            Website
                          </label>
                          <input
                            type="url"
                            value={website}
                            onChange={(e) => setWebsite(e.target.value)}
                            placeholder="https://example.com"
                            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                            Availability Status
                          </label>
                          <select
                            value={presenceStatus}
                            onChange={(e) => setPresenceStatus(e.target.value)}
                            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                          >
                            <option value="online">Online — Available</option>
                            <option value="away">Away — Step out</option>
                            <option value="busy">Busy — Do not disturb</option>
                            <option value="offline">Appear Offline</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                          Bio
                        </label>
                        <textarea
                          rows={3}
                          maxLength={280}
                          value={bio}
                          onChange={(e) => setBio(e.target.value)}
                          placeholder="Tell people what you build or share on Deep Connect..."
                          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingProfile || usernameStatus === 'taken'}
                          className="dc-glow-btn dc-accent-bg px-5 py-2.5 text-xs font-semibold text-white rounded-xl disabled:opacity-60 cursor-pointer"
                        >
                          {savingProfile ? 'Saving...' : 'Save Personal Info'}
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* Email Address & Verification */}
                  <section
                    id="setting-email-address"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'email-address' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <Mail className="w-4 h-4 text-[#0866FF]" />
                          Email Address
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          {currentUser.email} ·{' '}
                          <span
                            className={
                              currentUser.emailVerified
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-amber-600 dark:text-amber-400 font-semibold'
                            }
                          >
                            {currentUser.emailVerified ? 'Verified' : 'Verification pending'}
                          </span>
                        </p>
                      </div>
                      {!currentUser.emailVerified && (
                        <button
                          type="button"
                          onClick={handleRequestVerification}
                          className="text-xs font-semibold text-[#0866FF] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Send verification code
                        </button>
                      )}
                    </div>

                    {!currentUser.emailVerified && (
                      <div className="space-y-3 pt-2 border-t border-[#DFDDD5]/70 dark:border-[#27272A]">
                        {verificationCodePreview && (
                          <p className="text-xs text-[#111318] dark:text-slate-200 bg-[#F4F3EF] dark:bg-[#18181D] rounded-lg px-3 py-2">
                            Verification code:{' '}
                            <span className="font-mono font-bold tabular-nums">
                              {verificationCodePreview}
                            </span>
                          </p>
                        )}
                        <form onSubmit={handleVerifyEmail} className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            maxLength={6}
                            required
                            value={verifyCode}
                            onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="Enter 6-digit code"
                            className="w-44 px-3.5 py-2 font-mono text-sm tracking-widest rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                          />
                          <button
                            type="submit"
                            disabled={verifying}
                            className="dc-accent-bg px-4 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer"
                          >
                            {verifying ? 'Verifying...' : 'Verify Email'}
                          </button>
                        </form>
                      </div>
                    )}
                  </section>

                  {/* Change Password */}
                  <section
                    id="setting-change-password"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'change-password' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="space-y-0.5">
                      <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                        <Lock className="w-4 h-4 text-[#6428E8]" />
                        Change Password
                      </h3>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        Update your Deep Connect password (minimum 8 characters). Leave current password blank if you created your account with Google Sign-In.
                      </p>
                    </div>
                    <form onSubmit={handleChangePassword} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Current password (if set)"
                          className="px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="New password (8+ chars)"
                          className="px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          placeholder="Confirm new password"
                          className="px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-[#525763] dark:text-[#A1A1AA] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={revokeOtherOnPassChange}
                            onChange={(e) => setRevokeOtherOnPassChange(e.target.checked)}
                            className="accent-[#0866FF]"
                          />
                          Sign out other active devices after changing password
                        </label>
                        <button
                          type="submit"
                          disabled={changingPassword}
                          className="dc-glow-btn dc-accent-bg px-4 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-60 cursor-pointer"
                        >
                          {changingPassword ? 'Updating...' : 'Update Password'}
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* Account Verification (Deep ID Badge) */}
                  <section
                    id="setting-account-verification"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'account-verification' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <BadgeCheck className="w-4 h-4 text-[#0866FF]" />
                          Account Verification (Deep ID)
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          {currentUser.isVerifiedBadge || currentUser.deepIdVerified
                            ? 'Your Deep Connect identity is verified with a Deep ID badge.'
                            : currentUser.verificationStatus === 'pending'
                              ? 'Your verification request is currently under review by Deep Technologies.'
                              : 'Apply for an official Deep ID verification badge for your profile.'}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#0866FF] dark:text-blue-400 capitalize">
                        Status:{' '}
                        {currentUser.isVerifiedBadge || currentUser.deepIdVerified
                          ? 'Verified'
                          : currentUser.verificationStatus || 'Unverified'}
                      </span>
                    </div>
                    {!currentUser.isVerifiedBadge &&
                      !currentUser.deepIdVerified &&
                      currentUser.verificationStatus !== 'pending' && (
                      <form onSubmit={handleRequestAccountBadge} className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          maxLength={180}
                          value={verifyNote}
                          onChange={(e) => setVerifyNote(e.target.value)}
                          placeholder="Add a brief note about your public identity or organization..."
                          className="flex-1 min-w-[220px] px-3.5 py-2 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={requestingBadge}
                          className="dc-accent-bg px-4 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer"
                        >
                          {requestingBadge ? 'Submitting...' : 'Request Verification'}
                        </button>
                      </form>
                    )}
                  </section>

                  {/* Login Activity & Linked Accounts */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <section
                      id="setting-login-activity"
                      className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3 ${
                        highlightId === 'login-activity' ? 'ring-2 ring-[#0866FF]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <Laptop className="w-4 h-4 text-[#0866FF]" />
                          Login Activity
                        </h3>
                        <button
                          type="button"
                          onClick={() => openCategory('security', 'active-sessions')}
                          className="text-xs font-semibold text-[#0866FF] hover:underline cursor-pointer"
                        >
                          Manage all
                        </button>
                      </div>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        {loadingSessions
                          ? 'Checking recent sessions...'
                          : `${activeSessions.length} active session${activeSessions.length === 1 ? '' : 's'} currently signed in.`}
                      </p>
                      <div className="space-y-2">
                        {activeSessions.slice(0, 3).map((s) => (
                          <div
                            key={s.id}
                            className="p-2.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] text-xs flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#111318] dark:text-white truncate">
                                {s.deviceLabel}
                              </p>
                              <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA]">
                                {formatRelativeTime(s.lastActiveAt)}
                              </p>
                            </div>
                            {s.isCurrent && (
                              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                                This device
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>

                    <section
                      id="setting-linked-accounts"
                      className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3 ${
                        highlightId === 'linked-accounts' ? 'ring-2 ring-[#0866FF]' : ''
                      }`}
                    >
                      <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-[#6428E8]" />
                        Linked Accounts
                      </h3>
                      <div className="space-y-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] flex items-center justify-between">
                          <span className="font-medium text-[#111318] dark:text-white">
                            Email Identity
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Connected
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] flex items-center justify-between">
                          <span className="font-medium text-[#111318] dark:text-white">
                            Phone Number
                          </span>
                          <span className="text-[#525763] dark:text-[#A1A1AA] font-semibold">
                            {currentUser.phoneNumber ? currentUser.phoneNumber : 'Not linked'}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] flex items-center justify-between">
                          <span className="font-medium text-[#111318] dark:text-white">
                            Firebase / Google Auth
                          </span>
                          <span className="text-[#525763] dark:text-[#A1A1AA] font-semibold">
                            {auth.currentUser ? 'Linked' : 'Session Password'}
                          </span>
                        </div>
                      </div>
                    </section>
                  </div>

                  {/* Deactivate & Permanent Delete Account */}
                  <section
                    id="setting-deactivate-account"
                    className={`rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/20 p-6 space-y-4 ${
                      highlightId === 'deactivate-account' ? 'ring-2 ring-amber-500' : ''
                    }`}
                  >
                    <div className="space-y-1">
                      <h3 className="font-display text-base font-bold text-amber-900 dark:text-amber-300 flex items-center gap-2">
                        <UserMinus className="w-4 h-4" />
                        Temporarily Deactivate Account
                      </h3>
                      <p className="text-xs text-amber-800/90 dark:text-amber-200/80">
                        Hides your active presence and revokes all sessions. Sign back in anytime to automatically reactivate your Deep Connect account.
                      </p>
                    </div>
                    <form onSubmit={handleDeactivateAccount} className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={deactivateConfirmText}
                        onChange={(e) => setDeactivateConfirmText(e.target.value)}
                        placeholder='Type "DEACTIVATE"'
                        className="w-52 px-3.5 py-2 text-xs font-mono rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={deactivating}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-60 cursor-pointer"
                      >
                        {deactivating ? 'Deactivating...' : 'Deactivate Account'}
                      </button>
                    </form>
                  </section>

                  <section
                    id="setting-delete-account"
                    className={`rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/25 p-6 space-y-4 ${
                      highlightId === 'delete-account' ? 'ring-2 ring-rose-500' : ''
                    }`}
                  >
                    <div className="space-y-1">
                      <h3 className="font-display text-base font-bold text-rose-800 dark:text-rose-300 flex items-center gap-2">
                        <Trash2 className="w-4 h-4" />
                        Permanently Delete Account
                      </h3>
                      <p className="text-xs text-rose-700 dark:text-rose-200/80">
                        This action is irreversible. Your profile, keys, and sessions will be permanently erased.
                      </p>
                    </div>
                    <form onSubmit={handleDeleteAccount} className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder='Type "DELETE"'
                        className="w-44 px-3.5 py-2 text-xs font-mono rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      />
                      <input
                        type="password"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="Account password (if set)"
                        className="w-52 px-3.5 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={deleting}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60 cursor-pointer"
                      >
                        {deleting ? 'Deleting...' : 'Delete Permanently'}
                      </button>
                    </form>
                  </section>
                </div>
              )}

              {/* ============================================================
                  2. PRIVACY SETTINGS
              ============================================================ */}
              {activeCategory === 'privacy' && (
                <div className="space-y-6">
                  <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    <div
                      id="setting-private-public"
                      className={`pb-4 flex items-center justify-between gap-4 ${
                        highlightId === 'private-public' ? 'bg-[#0866FF]/5 -mx-2 px-2 py-2 rounded-xl' : ''
                      }`}
                    >
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Private Account
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          {currentUser.isPrivate
                            ? 'Private — Only approved followers can view your posts, stories, and highlights.'
                            : 'Public — Anyone on Deep Connect can discover and follow your profile.'}
                        </p>
                      </div>
                      <SwitchButton
                        label="Private Account"
                        checked={Boolean(currentUser.isPrivate)}
                        onClick={() =>
                          void handleProfilePatch(
                            { isPrivate: !currentUser.isPrivate },
                            !currentUser.isPrivate ? 'Account set to Private' : 'Account set to Public',
                          )
                        }
                      />
                    </div>

                    <div
                      id="setting-profile-visibility"
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Story Visibility
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Choose who can view your 24-hour stories by default.
                        </p>
                      </div>
                      <select
                        value={currentUser.storyPrivacy || 'everyone'}
                        onChange={(e) => void handleProfilePatch({ storyPrivacy: e.target.value })}
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="everyone">Everyone</option>
                        <option value="followers">Followers only</option>
                      </select>
                    </div>

                    <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Direct Message Requests
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Decide who can start a new private conversation with you.
                        </p>
                      </div>
                      <select
                        value={currentUser.allowDirectMessages || 'everyone'}
                        onChange={(e) =>
                          void handleProfilePatch({ allowDirectMessages: e.target.value })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="everyone">Everyone</option>
                        <option value="contacts">Existing contacts only</option>
                      </select>
                    </div>

                    <div
                      id="setting-last-seen"
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Last Seen Visibility
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Control who can see your last active timestamp.
                        </p>
                      </div>
                      <select
                        value={userSettings.lastSeenVisibility}
                        onChange={(e) =>
                          void handleExtendedPatch({
                            lastSeenVisibility: e.target.value as LastSeenVisibilityMode,
                          })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="everyone">Everyone</option>
                        <option value="contacts">Contacts only</option>
                        <option value="nobody">Nobody</option>
                      </select>
                    </div>

                    <div id="setting-online-status" className="py-4 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Online Status
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Show a green presence indicator when you are active on Deep Connect.
                        </p>
                      </div>
                      <SwitchButton
                        label="Online Status"
                        checked={currentUser.showOnlineStatus}
                        onClick={() =>
                          void handleProfilePatch({
                            showOnlineStatus: !currentUser.showOnlineStatus,
                          })
                        }
                      />
                    </div>

                    <div id="setting-read-receipts" className="py-4 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Read Receipts
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Let people know when you have read their messages.
                        </p>
                      </div>
                      <SwitchButton
                        label="Read Receipts"
                        checked={currentUser.showReadReceipts}
                        onClick={() =>
                          void handleProfilePatch({
                            showReadReceipts: !currentUser.showReadReceipts,
                          })
                        }
                      />
                    </div>

                    <div id="setting-typing-indicator" className="py-4 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Typing Indicator
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Display live typing activity inside active conversations.
                        </p>
                      </div>
                      <SwitchButton
                        label="Typing Indicator"
                        checked={currentUser.showTypingIndicator !== false}
                        onClick={() =>
                          void handleProfilePatch({
                            showTypingIndicator: currentUser.showTypingIndicator === false,
                          })
                        }
                      />
                    </div>

                    <div
                      id="setting-photo-visibility"
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Profile Photo Visibility
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Control who can view your avatar across chats and search.
                        </p>
                      </div>
                      <select
                        value={currentUser.profilePhotoVisibility || 'everyone'}
                        onChange={(e) =>
                          void handleProfilePatch({ profilePhotoVisibility: e.target.value })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="everyone">Everyone</option>
                        <option value="contacts">Contacts only</option>
                        <option value="nobody">Nobody</option>
                      </select>
                    </div>

                    <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Phone Number Visibility
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Decide who can see your linked mobile number.
                        </p>
                      </div>
                      <select
                        value={currentUser.phoneVisibility || 'contacts'}
                        onChange={(e) =>
                          void handleProfilePatch({ phoneVisibility: e.target.value })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="everyone">Everyone</option>
                        <option value="contacts">Contacts only</option>
                        <option value="nobody">Nobody (Hidden)</option>
                      </select>
                    </div>
                  </section>

                  {/* Location Sharing Permissions */}
                  <section
                    id="setting-location-sharing"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'location-sharing' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-[#0866FF]" />
                          Location Sharing Permissions
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Browser geolocation status:{' '}
                          <strong className="capitalize text-[#111318] dark:text-white">
                            {geoPermissionState === 'unavailable'
                              ? 'Unavailable on this device'
                              : geoPermissionState}
                          </strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={userSettings.locationSharingMode}
                          onChange={(e) =>
                            void handleExtendedPatch({
                              locationSharingMode: e.target.value as LocationSharingMode,
                            })
                          }
                          className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        >
                          <option value="off">Off</option>
                          <option value="while-using">While Using Deep Maps</option>
                          <option value="contacts">Share with Contacts</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleRequestLocationCheck}
                          disabled={geoPermissionState === 'unavailable'}
                          className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] disabled:opacity-45 cursor-pointer"
                        >
                          Check Access
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Blocked & Restricted Accounts */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <section
                      id="setting-blocked-accounts"
                      className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3 ${
                        highlightId === 'blocked-accounts' ? 'ring-2 ring-[#0866FF]' : ''
                      }`}
                    >
                      <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-rose-500" />
                        Blocked Accounts ({blockedList.length})
                      </h3>
                      {loadingBlocks ? (
                        <p className="text-xs text-[#525763]">Loading blocked accounts...</p>
                      ) : blockedList.length === 0 ? (
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          You have not blocked any accounts.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {blockedList.map((entry) => (
                            <div
                              key={entry.user.id}
                              className="p-2.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#111318] dark:text-white truncate">
                                  {entry.user.displayName}
                                </p>
                                <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] truncate">
                                  @{entry.user.username}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleUnblock(entry.user.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-white dark:hover:bg-[#111115] cursor-pointer"
                              >
                                Unblock
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section
                      id="setting-restricted-accounts"
                      className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3 ${
                        highlightId === 'restricted-accounts' ? 'ring-2 ring-[#0866FF]' : ''
                      }`}
                    >
                      <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
                        <UserMinus className="w-4 h-4 text-[#6428E8]" />
                        Restricted Accounts ({userSettings.restrictedUserIds.length})
                      </h3>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        Quietly limit interactions without blocking. Restricted users won&apos;t see your online status or read receipts.
                      </p>
                      <input
                        type="search"
                        value={restrictSearch}
                        onChange={(e) => setRestrictSearch(e.target.value)}
                        placeholder="Search user to restrict..."
                        className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      />
                      {restrictedProfiles.length > 0 && (
                        <div className="space-y-1.5">
                          {restrictedProfiles.map((u) => (
                            <div
                              key={`res-${u.id}`}
                              className="p-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="truncate font-semibold text-[#111318] dark:text-white">
                                {u.displayName} (@{u.username})
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleToggleRestricted(u.id)}
                                className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer shrink-0"
                              >
                                Unrestrict
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {restrictSearch.trim() && (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {filteredRestrictCandidates.map((u) => {
                            const isRest = userSettings.restrictedUserIds.includes(u.id);
                            return (
                              <div
                                key={u.id}
                                className="p-2 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="truncate text-[#111318] dark:text-white">
                                  {u.displayName} (@{u.username})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleRestricted(u.id)}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#0866FF] dark:text-blue-400 cursor-pointer shrink-0"
                                >
                                  {isRest ? 'Remove' : 'Restrict'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {/* ============================================================
                  3. SECURITY SETTINGS
              ============================================================ */}
              {activeCategory === 'security' && (
                <div className="space-y-6">
                  {/* Two-Factor Authentication */}
                  <section
                    id="setting-two-factor"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'two-factor' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <Lock className="w-4 h-4 text-[#0866FF]" />
                          Two-Factor Authentication (6-Digit PIN)
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          {currentUser.twoFactorEnabled
                            ? 'Protected — Your 6-digit PIN is required on new device sign-ins.'
                            : 'Add an extra layer of account protection with a 6-digit verification PIN.'}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          currentUser.twoFactorEnabled
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[#525763] dark:text-[#A1A1AA]'
                        }`}
                      >
                        {currentUser.twoFactorEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                    <form onSubmit={handleEnableDisable2FA} className="flex flex-wrap gap-2">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={twoFactorPin}
                        onChange={(e) => setTwoFactorPin(e.target.value.replace(/\D/g, ''))}
                        placeholder={
                          currentUser.twoFactorEnabled
                            ? 'Enter current 6-digit PIN to disable'
                            : 'Create 6-digit PIN'
                        }
                        className="w-60 px-3.5 py-2 text-sm font-mono tracking-widest rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={twoFactorBusy || twoFactorPin.length !== 6}
                        className={`px-4 py-2 text-xs font-semibold rounded-xl text-white disabled:opacity-55 cursor-pointer ${
                          currentUser.twoFactorEnabled
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'dc-accent-bg'
                        }`}
                      >
                        {twoFactorBusy
                          ? 'Updating...'
                          : currentUser.twoFactorEnabled
                            ? 'Disable 2FA'
                            : 'Enable 2FA'}
                      </button>
                    </form>
                  </section>

                  {/* Login Alerts & Security Notifications */}
                  <section
                    id="setting-login-alerts"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] ${
                      highlightId === 'login-alerts' || highlightId === 'security-notifications'
                        ? 'ring-2 ring-[#0866FF]'
                        : ''
                    }`}
                  >
                    <div className="pb-4 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Login Alerts
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Alert me immediately whenever my account is signed into from an unrecognized browser or device.
                        </p>
                      </div>
                      <SwitchButton
                        label="Login Alerts"
                        checked={userSettings.loginAlertsEnabled}
                        onClick={() =>
                          void handleExtendedPatch({
                            loginAlertsEnabled: !userSettings.loginAlertsEnabled,
                          })
                        }
                      />
                    </div>
                    <div className="py-4 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Security Notifications
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Notify me about password changes, key regenerations, and 2FA updates.
                        </p>
                      </div>
                      <SwitchButton
                        label="Security Notifications"
                        checked={userSettings.securityNotificationsEnabled}
                        onClick={() =>
                          void handleExtendedPatch({
                            securityNotificationsEnabled: !userSettings.securityNotificationsEnabled,
                          })
                        }
                      />
                    </div>
                    <div className="pt-4 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          AI Spam &amp; Phishing Shield
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Automatically score suspicious links and spam patterns in messages.
                        </p>
                      </div>
                      <SwitchButton
                        label="Spam Shield"
                        checked={currentUser.spamShieldEnabled !== false}
                        onClick={() =>
                          void handleProfilePatch({
                            spamShieldEnabled: currentUser.spamShieldEnabled === false,
                          })
                        }
                      />
                    </div>
                  </section>

                  {/* Active Sessions & Linked Devices */}
                  <section
                    id="setting-active-sessions"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'active-sessions' || highlightId === 'linked-devices'
                        ? 'ring-2 ring-[#0866FF]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <Monitor className="w-4 h-4 text-[#0866FF]" />
                          Active Sessions ({activeSessions.length})
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Review and revoke browsers or companion devices connected to your account.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void loadSessions()}
                          className="p-2 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-[#525763] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                          title="Refresh sessions"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        {activeSessions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeAllOtherSessions()}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            Sign Out Other Devices
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {activeSessions.map((s) => (
                        <div
                          key={s.id}
                          className="p-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/60 dark:bg-[#18181D] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#111318] dark:text-white flex items-center gap-2">
                              {s.isQrLinked ? (
                                <Smartphone className="w-3.5 h-3.5 text-[#6428E8]" />
                              ) : (
                                <Laptop className="w-3.5 h-3.5 text-[#0866FF]" />
                              )}
                              <span className="truncate">{s.deviceLabel}</span>
                              {s.isCurrent && (
                                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  · Current
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA]">
                              IP: {s.ipHint || 'Web'} · Active {formatRelativeTime(s.lastActiveAt)}
                            </p>
                          </div>
                          {!s.isCurrent && (
                            <button
                              type="button"
                              onClick={() => void handleRevokeSession(s.id)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div
                      id="setting-linked-devices"
                      className="pt-4 border-t border-[#DFDDD5]/70 dark:border-[#27272A] space-y-2"
                    >
                      <h4 className="text-xs font-bold text-[#111318] dark:text-white">
                        QR Linked Devices ({linkedDeviceSessions.length})
                      </h4>
                      {linkedDeviceSessions.length === 0 ? (
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          No QR-paired web companion devices linked yet. Pair devices securely from Deep ID.
                        </p>
                      ) : (
                        linkedDeviceSessions.map((d) => (
                          <div
                            key={`qr-${d.id}`}
                            className="p-2.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] flex items-center justify-between text-xs"
                          >
                            <span>{d.deviceLabel}</span>
                            <button
                              type="button"
                              onClick={() => void handleRevokeSession(d.id)}
                              className="text-rose-600 font-semibold hover:underline cursor-pointer"
                            >
                              Unlink
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </section>

                  {/* Password & E2EE Keys */}
                  <section
                    id="setting-password-auth"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-5 ${
                      highlightId === 'password-auth' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <KeyRound className="w-4 h-4 text-[#6428E8]" />
                          Password &amp; E2EE Identity Keys
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Browser-native RSA-OAEP-2048 &amp; AES-256-GCM encryption keys.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openCategory('account', 'change-password')}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                      >
                        Change Password
                      </button>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] space-y-1">
                      <p className="text-[11px] font-semibold text-[#525763] dark:text-[#A1A1AA]">
                        Device Key Fingerprint
                      </p>
                      <p className="font-mono text-xs text-[#111318] dark:text-white break-all">
                        {myKeyFingerprint || 'Initializing Web Crypto identity key...'}
                      </p>
                      {keyMismatchWithServer && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1 pt-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Local key differs from your encrypted cloud backup — restore below.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <form onSubmit={handleCreateBackup} className="space-y-2">
                        <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                          Create / Update Encrypted Key Backup
                        </label>
                        <input
                          type="password"
                          required
                          minLength={10}
                          value={backupPassphrase}
                          onChange={(e) => setBackupPassphrase(e.target.value)}
                          placeholder="Recovery passphrase (10+ chars)"
                          className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={e2eeBusy}
                          className="dc-accent-bg px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-55"
                        >
                          Save Encrypted Backup
                        </button>
                      </form>

                      <form onSubmit={handleRestoreBackup} className="space-y-2">
                        <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
                          Restore Key Backup on This Device
                        </label>
                        <input
                          type="password"
                          required
                          value={restorePassphrase}
                          onChange={(e) => setRestorePassphrase(e.target.value)}
                          placeholder="Enter recovery passphrase"
                          className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={e2eeBusy}
                            className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                          >
                            Restore Key
                          </button>
                          <button
                            type="button"
                            disabled={e2eeBusy}
                            onClick={() => void handleRegenerateKeys()}
                            className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            Regenerate
                          </button>
                        </div>
                      </form>
                    </div>
                  </section>

                  {/* Manual Spam / Phishing Scanner */}
                  <section
                    id="setting-security-notifications"
                    className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4"
                  >
                    <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                      <Shield className="w-4 h-4 text-[#0866FF]" />
                      Suspicious Message &amp; Link Scanner
                    </h3>
                    <form onSubmit={handleRunSpamScan} className="space-y-3">
                      <textarea
                        rows={2}
                        value={spamText}
                        onChange={(e) => setSpamText(e.target.value)}
                        placeholder="Paste a suspicious message or URL to evaluate risk..."
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-xs text-[#525763] dark:text-[#A1A1AA] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={spamUseAi}
                            onChange={(e) => setSpamUseAi(e.target.checked)}
                            className="accent-[#0866FF]"
                          />
                          Enhance with Gemini Security Analysis
                        </label>
                        <button
                          type="submit"
                          disabled={spamBusy || !spamText.trim()}
                          className="dc-accent-bg px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-55 cursor-pointer"
                        >
                          {spamBusy ? 'Scanning...' : 'Run Security Scan'}
                        </button>
                      </div>
                    </form>
                    {spamResult && (
                      <div className="p-3.5 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] text-xs space-y-1">
                        <p className="font-semibold text-[#111318] dark:text-white">
                          Verdict:{' '}
                          <span className="uppercase">
                            {spamResult.isSpam ? 'Spam / Risky' : 'Safe'}
                          </span>{' '}
                          (Risk Level: <span className="uppercase">{spamResult.riskLevel}</span>)
                        </p>
                        {spamResult.recommendation && (
                          <p className="text-[#525763] dark:text-[#A1A1AA]">
                            {spamResult.recommendation}
                          </p>
                        )}
                        {spamResult.reasons?.length > 0 && (
                          <p className="text-[#525763] dark:text-[#A1A1AA]">
                            Signals: {spamResult.reasons.join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* ============================================================
                  4. CHAT SETTINGS
              ============================================================ */}
              {activeCategory === 'chat' && (
                <div className="space-y-6">
                  {/* Chat Wallpaper & Theme */}
                  <section
                    id="setting-chat-wallpaper"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-5 ${
                      highlightId === 'chat-wallpaper' || highlightId === 'chat-theme'
                        ? 'ring-2 ring-[#0866FF]'
                        : ''
                    }`}
                  >
                    <div className="space-y-2">
                      <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
                        Chat Wallpaper
                      </h3>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        Choose the default canvas backdrop for your conversations.
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                        {CHAT_WALLPAPERS.map((w) => {
                          const active = (currentUser.chatWallpaper || 'default') === w.id;
                          return (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() =>
                                void handleProfilePatch(
                                  { chatWallpaper: w.id },
                                  `Wallpaper: ${w.label}`,
                                )
                              }
                              className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                active
                                  ? 'border-[#0866FF] bg-[#0866FF]/8 dark:bg-[#0866FF]/15'
                                  : 'border-[#DFDDD5] dark:border-[#27272A] hover:border-[#0866FF]/50'
                              }`}
                            >
                              <span className="text-xs font-semibold text-[#111318] dark:text-white">
                                {w.label}
                              </span>
                              {active && <Check className="w-4 h-4 text-[#0866FF] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      id="setting-chat-theme"
                      className="pt-4 border-t border-[#DFDDD5]/70 dark:border-[#27272A] space-y-2"
                    >
                      <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
                        Chat Bubble Theme
                      </h3>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        Instantly personalizes your outgoing message bubble gradient in Chats.
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
                        {CHAT_THEME_OPTIONS.map((opt) => {
                          const selected = userSettings.chatTheme === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                void handleExtendedPatch(
                                  { chatTheme: opt.id },
                                  `Chat theme: ${opt.label}`,
                                )
                              }
                              className={`p-3 rounded-xl border text-left space-y-2 transition-all cursor-pointer ${
                                selected
                                  ? 'border-[#0866FF] ring-2 ring-[#0866FF]/30'
                                  : 'border-[#DFDDD5] dark:border-[#27272A]'
                              }`}
                            >
                              <div
                                className={`h-7 w-full rounded-lg bg-gradient-to-br ${opt.preview}`}
                              />
                              <p className="text-[11px] font-semibold text-[#111318] dark:text-white truncate">
                                {opt.label}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  {/* Messaging Controls */}
                  <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    <div id="setting-chat-msg-notif" className="pb-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Message Notifications
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Alert me when new encrypted direct or group messages arrive.
                        </p>
                      </div>
                      <SwitchButton
                        label="Message Notifications"
                        checked={currentUser.notifyMessages}
                        onClick={() =>
                          void handleProfilePatch({
                            notifyMessages: !currentUser.notifyMessages,
                          })
                        }
                      />
                    </div>

                    <div
                      id="setting-group-privacy"
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Group Privacy
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Control who is allowed to add you to group conversations.
                        </p>
                      </div>
                      <select
                        value={currentUser.groupAddPrivacy || 'everyone'}
                        onChange={(e) =>
                          void handleProfilePatch({ groupAddPrivacy: e.target.value })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="everyone">Everyone</option>
                        <option value="contacts">Contacts only</option>
                        <option value="nobody">Nobody</option>
                      </select>
                    </div>

                    <div
                      id="setting-media-auto-download"
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Media Auto-Download
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Automatically preload images, voice notes, and videos in chats.
                        </p>
                      </div>
                      <select
                        value={userSettings.mediaAutoDownload}
                        onChange={(e) =>
                          void handleExtendedPatch({
                            mediaAutoDownload: e.target.value as MediaAutoDownloadMode,
                          })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="wifi">Wi-Fi Only</option>
                        <option value="always">Always</option>
                        <option value="never">Never (Manual Tap)</option>
                      </select>
                    </div>

                    <div id="setting-enter-key" className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Enter Key Sends Message
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          {userSettings.enterToSend
                            ? 'Pressing Enter sends immediately (Shift+Enter adds a new line).'
                            : 'Pressing Enter inserts a new line (Ctrl/Cmd+Enter or Send button sends).'}
                        </p>
                      </div>
                      <SwitchButton
                        label="Enter Key Sends Message"
                        checked={userSettings.enterToSend}
                        onClick={() =>
                          void handleExtendedPatch({
                            enterToSend: !userSettings.enterToSend,
                          })
                        }
                      />
                    </div>

                    <div
                      id="setting-disappearing-messages"
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white flex items-center gap-1.5">
                          <Timer className="w-4 h-4 text-[#6428E8]" />
                          Default Disappearing Messages
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Default self-destruct timer applied to newly created chats.
                        </p>
                      </div>
                      <select
                        value={String(userSettings.defaultDisappearingTtlSec)}
                        onChange={(e) =>
                          void handleExtendedPatch({
                            defaultDisappearingTtlSec: Number(e.target.value),
                          })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="0">Off</option>
                        <option value="86400">24 Hours</option>
                        <option value="604800">7 Days</option>
                        <option value="2592000">30 Days</option>
                      </select>
                    </div>

                    <div
                      id="setting-archived-chats"
                      className="pt-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white flex items-center gap-1.5">
                          <Archive className="w-4 h-4 text-[#0866FF]" />
                          Archived Chats ({archivedChatsCount})
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          View or unarchive conversations hidden from your main inbox.
                        </p>
                      </div>
                      {onOpenArchivedChats && (
                        <button
                          type="button"
                          onClick={onOpenArchivedChats}
                          className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                        >
                          Open Chats
                        </button>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* ============================================================
                  5. NOTIFICATIONS
              ============================================================ */}
              {activeCategory === 'notifications' && (
                <div className="space-y-6">
                  {/* Browser Push Notifications */}
                  <section
                    id="setting-push-notifications"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'push-notifications' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <Bell className="w-4 h-4 text-[#0866FF]" />
                          Push Notifications
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          {!pushSupported
                            ? 'Unavailable in this browser environment.'
                            : pushPermission === 'denied'
                              ? 'Blocked in browser settings — allow notifications for this site to enable.'
                              : pushPermission === 'granted' && userSettings.pushNotificationsEnabled
                                ? 'Active — Real-time desktop/browser alerts are enabled.'
                                : 'Receive native browser alerts when Deep Connect is in the background.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {!pushSupported ? (
                          <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                            Unavailable
                          </span>
                        ) : (
                          <>
                            {pushPermission === 'granted' && userSettings.pushNotificationsEnabled && (
                              <button
                                type="button"
                                onClick={handleSendTestPush}
                                className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                              >
                                Test Push
                              </button>
                            )}
                            <SwitchButton
                              label="Push Notifications"
                              checked={
                                pushPermission === 'granted' &&
                                userSettings.pushNotificationsEnabled
                              }
                              onClick={() => void handleTogglePushNotifications()}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Category Notification Toggles */}
                  <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    {[
                      {
                        id: 'notif-messages',
                        title: 'Message Notifications',
                        desc: 'Direct messages, replies, and group chat alerts.',
                        checked: currentUser.notifyMessages,
                        onToggle: () =>
                          void handleProfilePatch({ notifyMessages: !currentUser.notifyMessages }),
                      },
                      {
                        id: 'notif-calls',
                        title: 'Call Notifications',
                        desc: 'Incoming voice, video, and group WebRTC call rings.',
                        checked: userSettings.notifyCalls,
                        onToggle: () =>
                          void handleExtendedPatch({ notifyCalls: !userSettings.notifyCalls }),
                      },
                      {
                        id: 'notif-likes',
                        title: 'Likes and Comments',
                        desc: 'Reactions, comments, and replies on your posts and reels.',
                        checked: userSettings.notifyLikesComments && currentUser.notifyMentions,
                        onToggle: () => {
                          const next = !(
                            userSettings.notifyLikesComments && currentUser.notifyMentions
                          );
                          void handleProfilePatch({ notifyMentions: next });
                          void handleExtendedPatch({ notifyLikesComments: next });
                        },
                      },
                      {
                        id: 'notif-followers',
                        title: 'Followers',
                        desc: 'New followers and private account follow requests.',
                        checked: userSettings.notifyFollowers,
                        onToggle: () =>
                          void handleExtendedPatch({
                            notifyFollowers: !userSettings.notifyFollowers,
                          }),
                      },
                      {
                        id: 'notif-communities',
                        title: 'Community Updates',
                        desc: 'Announcements, pinned posts, and join approvals in Communities.',
                        checked: userSettings.notifyCommunities && currentUser.notifyGroups,
                        onToggle: () => {
                          const next = !(
                            userSettings.notifyCommunities && currentUser.notifyGroups
                          );
                          void handleProfilePatch({ notifyGroups: next });
                          void handleExtendedPatch({ notifyCommunities: next });
                        },
                      },
                      {
                        id: 'notif-channels',
                        title: 'Channel Updates',
                        desc: 'New broadcast updates and polls from Channels you follow.',
                        checked: userSettings.notifyChannels,
                        onToggle: () =>
                          void handleExtendedPatch({
                            notifyChannels: !userSettings.notifyChannels,
                          }),
                      },
                      {
                        id: 'notif-email',
                        title: 'Email Notifications',
                        desc: 'Important security digests and account updates sent to your email.',
                        checked: userSettings.notifyEmail,
                        onToggle: () =>
                          void handleExtendedPatch({ notifyEmail: !userSettings.notifyEmail }),
                      },
                    ].map((row) => (
                      <div
                        key={row.id}
                        id={`setting-${row.id}`}
                        className={`py-4 first:pt-0 last:pb-0 flex items-center justify-between gap-4 ${
                          highlightId === row.id ? 'bg-[#0866FF]/5 -mx-2 px-2 rounded-xl' : ''
                        }`}
                      >
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-[#111318] dark:text-white">
                            {row.title}
                          </p>
                          <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                            {row.desc}
                          </p>
                        </div>
                        <SwitchButton
                          label={row.title}
                          checked={row.checked}
                          onClick={row.onToggle}
                        />
                      </div>
                    ))}
                  </section>

                  {/* Notification Sounds */}
                  <section
                    id="setting-notif-sounds"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      highlightId === 'notif-sounds' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="space-y-0.5">
                      <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-[#6428E8]" />
                        Notification Sounds
                      </h3>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        Choose the chime played for incoming messages and alerts.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={currentUser.notificationSound || 'chime'}
                        onChange={(e) => {
                          const sound = e.target.value;
                          playNotificationSound(sound);
                          void handleProfilePatch({ notificationSound: sound });
                        }}
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        {NOTIFICATION_SOUNDS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          playNotificationSound(currentUser.notificationSound || 'chime')
                        }
                        className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                      >
                        Preview
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {/* ============================================================
                  6. APPEARANCE
              ============================================================ */}
              {activeCategory === 'appearance' && (
                <div className="space-y-6">
                  {/* Light / Dark / System Default */}
                  <section
                    id="setting-theme-mode"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'theme-mode' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="space-y-0.5">
                      <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
                        Theme Mode
                      </h3>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        Active appearance: <strong className="capitalize">{theme}</strong> (Mode:{' '}
                        <strong className="capitalize">{effectiveThemeMode}</strong>).
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        {
                          id: 'light' as ThemeModePreference,
                          label: 'Light Mode',
                          desc: 'Porcelain light canvas',
                          icon: Sun,
                        },
                        {
                          id: 'dark' as ThemeModePreference,
                          label: 'Dark Mode',
                          desc: 'Obsidian dark canvas',
                          icon: Moon,
                        },
                        {
                          id: 'system' as ThemeModePreference,
                          label: 'System Default',
                          desc: 'Match OS appearance',
                          icon: Monitor,
                        },
                      ].map((opt) => {
                        const Icon = opt.icon;
                        const active = effectiveThemeMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void handleSetThemeChoice(opt.id)}
                            className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                              active
                                ? 'border-[#0866FF] bg-[#0866FF]/8 dark:bg-[#0866FF]/15 ring-1 ring-[#0866FF]'
                                : 'border-[#DFDDD5] dark:border-[#27272A] hover:border-[#0866FF]/50'
                            }`}
                          >
                            <Icon
                              className={`w-5 h-5 shrink-0 ${
                                active ? 'text-[#0866FF]' : 'text-[#525763] dark:text-[#A1A1AA]'
                              }`}
                            />
                            <div>
                              <p className="text-sm font-semibold text-[#111318] dark:text-white">
                                {opt.label}
                              </p>
                              <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA]">
                                {opt.desc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Accent Color */}
                  <section
                    id="setting-accent-color"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'accent-color' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="space-y-0.5">
                      <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
                        Accent Color &amp; Glow
                      </h3>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                        Customize buttons, active indicators, and interactive glow accents across Deep Connect.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      {(Object.keys(ACCENT_COLOR_TOKENS) as AccentColorPreset[]).map((key) => {
                        const token = ACCENT_COLOR_TOKENS[key];
                        const active = userSettings.accentColor === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() =>
                              void handleExtendedPatch(
                                { accentColor: key },
                                `Accent: ${token.label}`,
                              )
                            }
                            className={`p-3 rounded-xl border text-left space-y-2 transition-all cursor-pointer ${
                              active
                                ? 'border-[#0866FF] ring-2 ring-[#0866FF]/30'
                                : 'border-[#DFDDD5] dark:border-[#27272A]'
                            }`}
                          >
                            <div
                              className={`h-8 w-full rounded-lg bg-gradient-to-r ${token.swatch} flex items-center justify-center`}
                            >
                              {active && <Check className="w-4 h-4 text-white" />}
                            </div>
                            <p className="text-[11px] font-semibold text-[#111318] dark:text-white truncate">
                              {token.label}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Font Size, Chat Display & Animation Preferences */}
                  <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-5">
                    <div id="setting-font-size" className="space-y-2">
                      <p className="text-sm font-semibold text-[#111318] dark:text-white">
                        Font Size
                      </p>
                      <div className="grid grid-cols-4 gap-2">
                        {(
                          [
                            { id: 'small', label: 'Small' },
                            { id: 'normal', label: 'Normal' },
                            { id: 'large', label: 'Large' },
                            { id: 'xlarge', label: 'Extra Large' },
                          ] as Array<{ id: TextScaleOption; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              void ecosystem.updatePreferences({ textScale: opt.id });
                              flashSaved(`Font: ${opt.label}`);
                            }}
                            className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                              ecosystem.textScale === opt.id
                                ? 'dc-accent-bg border-transparent text-white'
                                : 'border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      id="setting-chat-display"
                      className="pt-4 border-t border-[#DFDDD5]/70 dark:border-[#27272A] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Chat Display Density
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Switch between spacious comfortable bubbles or compact high-density messages.
                        </p>
                      </div>
                      <div className="inline-flex rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] p-1 border border-[#DFDDD5] dark:border-[#27272A]">
                        {(['comfortable', 'compact'] as ChatDensityMode[]).map((density) => (
                          <button
                            key={density}
                            type="button"
                            onClick={() =>
                              void handleExtendedPatch(
                                { chatDensity: density },
                                `Density: ${density}`,
                              )
                            }
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                              userSettings.chatDensity === density
                                ? 'dc-accent-bg text-white'
                                : 'text-[#525763] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {density}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      id="setting-animation-prefs"
                      className="pt-4 border-t border-[#DFDDD5]/70 dark:border-[#27272A] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Animation Preferences
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Adjust page transitions, hover lift, and glowing gradient effects.
                        </p>
                      </div>
                      <div className="inline-flex rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] p-1 border border-[#DFDDD5] dark:border-[#27272A]">
                        {(['full', 'subtle', 'reduced'] as AnimationPreferenceMode[]).map((pref) => (
                          <button
                            key={pref}
                            type="button"
                            onClick={() => {
                              void handleExtendedPatch({ animationPreference: pref });
                              if (pref === 'reduced') {
                                void ecosystem.updatePreferences({ reducedMotion: true });
                              } else if (ecosystem.reducedMotion) {
                                void ecosystem.updatePreferences({ reducedMotion: false });
                              }
                            }}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                              userSettings.animationPreference === pref
                                ? 'dc-accent-bg text-white'
                                : 'text-[#525763] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {pref}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* ============================================================
                  7. DATA & STORAGE
              ============================================================ */}
              {activeCategory === 'storage' && (
                <div className="space-y-6">
                  {/* Real Storage Usage */}
                  <section
                    id="setting-storage-usage"
                    className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
                      highlightId === 'storage-usage' ? 'ring-2 ring-[#0866FF]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <HardDrive className="w-4 h-4 text-[#0866FF]" />
                          Storage Usage
                        </h3>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Media and attachments stored across your chats, posts, reels, and vault.
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#111318] dark:text-white tabular-nums">
                        {loadingStorage
                          ? 'Calculating...'
                          : storage
                            ? formatFileSize(storage.totalBytes)
                            : '0 B'}
                      </span>
                    </div>

                    {storage && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        {[
                          { label: 'Images', bytes: storage.imagesBytes },
                          { label: 'Videos', bytes: storage.videosBytes },
                          { label: 'Voice & Audio', bytes: storage.audioBytes },
                          { label: 'Documents', bytes: storage.documentsBytes },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="p-3 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] space-y-1"
                          >
                            <p className="text-[#525763] dark:text-[#A1A1AA]">{item.label}</p>
                            <p className="font-mono font-bold text-[#111318] dark:text-white tabular-nums">
                              {formatFileSize(item.bytes)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Media Management, Auto-Download & Clear Cache */}
                  <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    <div id="setting-media-management" className="pb-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          High-Quality Media Uploads
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Preserve full resolution when uploading photos, reels, and stories.
                        </p>
                      </div>
                      <SwitchButton
                        label="High-Quality Media Uploads"
                        checked={userSettings.highQualityUploads}
                        onClick={() =>
                          void handleExtendedPatch({
                            highQualityUploads: !userSettings.highQualityUploads,
                          })
                        }
                      />
                    </div>

                    <div
                      id="setting-storage-autodownload"
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Auto-Download Media
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Save mobile data by restricting automatic downloads to Wi-Fi.
                        </p>
                      </div>
                      <select
                        value={userSettings.mediaAutoDownload}
                        onChange={(e) =>
                          void handleExtendedPatch({
                            mediaAutoDownload: e.target.value as MediaAutoDownloadMode,
                          })
                        }
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                      >
                        <option value="wifi">Wi-Fi Only</option>
                        <option value="always">Always</option>
                        <option value="never">Never</option>
                      </select>
                    </div>

                    <div
                      id="setting-clear-cache"
                      className="py-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Clear Local Cache
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Clears temporary browser cache without signing you out or removing E2EE keys.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={clearingCache}
                        onClick={handleClearCache}
                        className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                      >
                        {clearingCache ? 'Clearing...' : 'Clear Cache'}
                      </button>
                    </div>

                    <div
                      id="setting-data-export"
                      className="py-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Export My Data (JSON Archive)
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Download a complete copy of your profile, settings, posts, and contacts.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={exportingData}
                        onClick={() => void handleExportMyData()}
                        className="dc-glow-btn dc-accent-bg inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {exportingData ? 'Preparing...' : 'Download JSON'}
                      </button>
                    </div>

                    <div
                      id="setting-backup-settings"
                      className="pt-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-[#111318] dark:text-white flex items-center gap-1.5">
                            <Cloud className="w-4 h-4 text-[#0866FF]" />
                            Automatic Cloud Settings Sync
                          </p>
                          <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                            Keep settings synced across PostgreSQL and Firebase Cloud Firestore. E2EE Key Backup:{' '}
                            <strong>{currentUser.hasE2eeBackup ? 'Saved' : 'Not backed up'}</strong>
                          </p>
                        </div>
                        <SwitchButton
                          label="Automatic Cloud Sync"
                          checked={userSettings.autoCloudBackup}
                          onClick={() =>
                            void handleExtendedPatch({
                              autoCloudBackup: !userSettings.autoCloudBackup,
                            })
                          }
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={syncingCloud}
                          onClick={() => void handleManualCloudSync()}
                          className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                        >
                          {syncingCloud ? 'Syncing...' : 'Sync Settings Now'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openCategory('security', 'password-auth')}
                          className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#0866FF] hover:underline cursor-pointer"
                        >
                          Manage E2EE Key Backup
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Deep AI Quota & Smart Feature Opt-Ins */}
                  {aiQuota && (
                    <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
                          <Cpu className="w-4 h-4 text-[#6428E8]" />
                          Deep AI Usage &amp; Smart Features
                        </h3>
                        <span className="font-mono text-xs text-[#525763] dark:text-[#A1A1AA] tabular-nums">
                          {aiQuota.usedUnitsToday} / {aiQuota.dailyLimitUnits} today
                        </span>
                      </div>
                      <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                        {[
                          {
                            key: 'smartReplies',
                            label: 'Smart Reply Suggestions',
                            val: aiQuota.userFlags?.smartReplies ?? aiQuota.platformFlags?.smartReplies ?? true,
                          },
                          {
                            key: 'chatSummary',
                            label: 'AI Chat Summaries',
                            val: aiQuota.userFlags?.chatSummary ?? aiQuota.platformFlags?.chatSummary ?? true,
                          },
                          {
                            key: 'captionWriter',
                            label: 'Post & Reel Caption Writer',
                            val: aiQuota.userFlags?.captionWriter ?? aiQuota.platformFlags?.captionWriter ?? true,
                          },
                          {
                            key: 'semanticSearch',
                            label: 'Semantic Memory Search',
                            val: aiQuota.userFlags?.semanticSearch ?? aiQuota.platformFlags?.semanticSearch ?? true,
                          },
                        ].map((f) => (
                          <div key={f.key} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between">
                            <span className="text-xs font-semibold text-[#111318] dark:text-white">
                              {f.label}
                            </span>
                            <SwitchButton
                              label={f.label}
                              checked={Boolean(f.val)}
                              onClick={() => void handleToggleAiFeature(f.key, !f.val)}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {/* ============================================================
                  8. ACCESSIBILITY
              ============================================================ */}
              {activeCategory === 'accessibility' && (
                <div className="space-y-6">
                  <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    <div id="setting-reduce-motion" className="pb-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Reduce Motion
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Minimizes page transitions, hover animations, and moving gradients.
                        </p>
                      </div>
                      <SwitchButton
                        label="Reduce Motion"
                        checked={ecosystem.reducedMotion}
                        onClick={() => {
                          const next = !ecosystem.reducedMotion;
                          void ecosystem.updatePreferences({ reducedMotion: next });
                          void handleExtendedPatch({
                            animationPreference: next ? 'reduced' : 'full',
                          });
                        }}
                      />
                    </div>

                    <div id="setting-high-contrast" className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          High Contrast Mode
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Increases contrast and focus outlines for improved readability.
                        </p>
                      </div>
                      <SwitchButton
                        label="High Contrast Mode"
                        checked={ecosystem.highContrast}
                        onClick={() => {
                          void ecosystem.updatePreferences({
                            highContrast: !ecosystem.highContrast,
                          });
                          flashSaved('Contrast updated');
                        }}
                      />
                    </div>

                    <div id="setting-a11y-text-size" className="py-4 space-y-2">
                      <p className="text-sm font-semibold text-[#111318] dark:text-white">
                        Text Size
                      </p>
                      <div className="grid grid-cols-4 gap-2">
                        {(
                          [
                            { id: 'small', label: 'A- Small' },
                            { id: 'normal', label: 'A Normal' },
                            { id: 'large', label: 'A+ Large' },
                            { id: 'xlarge', label: 'A++ XL' },
                          ] as Array<{ id: TextScaleOption; label: string }>
                        ).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              void ecosystem.updatePreferences({ textScale: s.id });
                              flashSaved(`Text size: ${s.id}`);
                            }}
                            className={`py-2.5 px-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                              ecosystem.textScale === s.id
                                ? 'dc-accent-bg border-transparent text-white'
                                : 'border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div id="setting-screen-reader" className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Screen Reader Optimization
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Enables descriptive ARIA announcements and keyboard-first hints.
                        </p>
                      </div>
                      <SwitchButton
                        label="Screen Reader Optimization"
                        checked={userSettings.screenReaderOptimized}
                        onClick={() =>
                          void handleExtendedPatch({
                            screenReaderOptimized: !userSettings.screenReaderOptimized,
                          })
                        }
                      />
                    </div>

                    <div className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Live Captions (Calls &amp; Deep Live)
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Display real-time captions during voice/video calls and live rooms.
                        </p>
                      </div>
                      <SwitchButton
                        label="Live Captions"
                        checked={ecosystem.liveCaptionsEnabled}
                        onClick={() => {
                          void ecosystem.updatePreferences({
                            liveCaptionsEnabled: !ecosystem.liveCaptionsEnabled,
                          });
                          flashSaved('Live captions updated');
                        }}
                      />
                    </div>

                    <div className="py-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Text-to-Speech (TTS) Engine
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          Choose instant browser speech or neural Gemini TTS for reading messages aloud.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] p-1 border border-[#DFDDD5] dark:border-[#27272A]">
                          {(
                            [
                              { id: 'browser', label: 'Browser' },
                              { id: 'gemini', label: 'Gemini TTS' },
                            ] as const
                          ).map((eng) => (
                            <button
                              key={eng.id}
                              type="button"
                              onClick={() => {
                                void ecosystem.updatePreferences({ ttsEngine: eng.id });
                                flashSaved(`TTS: ${eng.label}`);
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                ecosystem.ttsEngine === eng.id
                                  ? 'dc-accent-bg text-white'
                                  : 'text-[#525763] dark:text-[#A1A1AA]'
                              }`}
                            >
                              {eng.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void ecosystem.speakText('Deep Connect accessibility voice is active.')
                          }
                          className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                        >
                          Test Voice
                        </button>
                      </div>
                    </div>

                    <div className="py-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#111318] dark:text-white">
                          Hands-Free Voice Navigation
                        </p>
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                          {ecosystem.voiceNavSupported
                            ? 'Say "Messages", "Feed", "Dark mode", or "Settings" to navigate.'
                            : 'Speech recognition is unavailable in this browser.'}
                        </p>
                      </div>
                      {ecosystem.voiceNavSupported ? (
                        <button
                          type="button"
                          onClick={ecosystem.toggleVoiceNav}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer ${
                            ecosystem.voiceNavListening ? 'bg-rose-600' : 'dc-accent-bg'
                          }`}
                        >
                          {ecosystem.voiceNavListening ? (
                            <MicOff className="w-3.5 h-3.5" />
                          ) : (
                            <Mic className="w-3.5 h-3.5" />
                          )}
                          {ecosystem.voiceNavListening ? 'Stop Listening' : 'Start Voice Nav'}
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                          Unavailable
                        </span>
                      )}
                    </div>

                    {/* Interface Language & Chat Translation */}
                    <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#111318] dark:text-white flex items-center gap-1.5">
                          <Languages className="w-3.5 h-3.5 text-[#0866FF]" />
                          Interface Language
                        </label>
                        <div className="flex gap-1.5">
                          {UI_LANGUAGES.map((l) => (
                            <button
                              key={l.code}
                              type="button"
                              onClick={() => {
                                void ecosystem.updatePreferences({
                                  language: l.code as UiLanguageCode,
                                });
                                flashSaved(`Language: ${l.nativeLabel}`);
                              }}
                              className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                                ecosystem.uiLanguage === l.code
                                  ? 'dc-accent-bg border-transparent text-white'
                                  : 'border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white'
                              }`}
                            >
                              {l.nativeLabel}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#111318] dark:text-white">
                          Preferred Chat Translation Language
                        </label>
                        <select
                          value={ecosystem.preferredTranslateLanguage}
                          onChange={(e) => {
                            void ecosystem.updatePreferences({
                              preferredTranslateLanguage: e.target.value,
                            });
                            flashSaved('Translation language saved');
                          }}
                          className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white"
                        >
                          {TRANSLATE_LANGUAGES.map((lang) => (
                            <option key={lang.code} value={lang.code}>
                              {lang.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* ============================================================
                  9. HELP & SUPPORT
              ============================================================ */}
              {activeCategory === 'support' && (
                <HelpSupportSubpage
                  currentUser={currentUser}
                  highlightId={highlightId}
                  onVisitPublicPage={onVisitPublicPage}
                />
              )}

              {/* ============================================================
                  10. ABOUT DEEP CONNECT
              ============================================================ */}
              {activeCategory === 'about' && (
                <AboutDeepConnectSubpage
                  highlightId={highlightId}
                  onVisitPublicPage={onVisitPublicPage}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
