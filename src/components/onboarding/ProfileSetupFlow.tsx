import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Globe,
  Loader2,
  Lock,
  LogOut,
  UserCheck,
} from 'lucide-react';
import { BrandLogo, UserAvatar } from '../BrandLogo.tsx';
import { apiFetch, apiUpload } from '../../lib/api.ts';
import type { UserProfile } from '../../types/deepconnect.ts';

interface ProfileSetupFlowProps {
  user: UserProfile;
  onComplete: (updatedUser: UserProfile) => void;
  onSignOut: () => void;
}

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

export const ProfileSetupFlow: React.FC<ProfileSetupFlowProps> = ({
  user,
  onComplete,
  onSignOut,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl || null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [username, setUsername] = useState(user.username || '');
  const [bio, setBio] = useState(user.bio || '');
  const [isPrivate, setIsPrivate] = useState<boolean>(Boolean(user.isPrivate));

  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [usernameFeedback, setUsernameFeedback] = useState<string>('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Debounced live username availability check
  useEffect(() => {
    const cleaned = username.trim().toLowerCase().replace(/^@+/, '');
    if (!cleaned) {
      setUsernameStatus('invalid');
      setUsernameFeedback('Username is required (3–30 characters).');
      return undefined;
    }
    if (!/^[a-z0-9_]{3,30}$/.test(cleaned)) {
      setUsernameStatus('invalid');
      setUsernameFeedback(
        'Use 3–30 lowercase letters, numbers, or underscores only.',
      );
      return undefined;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameFeedback('Checking availability...');

    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{
          available: boolean;
          valid: boolean;
          reason: string;
        }>(
          `/api/auth/check-username?username=${encodeURIComponent(cleaned)}&excludeUserId=${encodeURIComponent(String(user.id))}`,
          {},
          { requireAuth: false },
        );
        if (cancelled) return;
        if (res.available && res.valid) {
          setUsernameStatus('available');
          setUsernameFeedback(res.reason || 'Username is available.');
        } else {
          setUsernameStatus(res.valid ? 'taken' : 'invalid');
          setUsernameFeedback(res.reason || 'Username is already taken.');
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus('idle');
          setUsernameFeedback('');
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, user.id]);

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError('Please upload a JPG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Profile photo must be 5 MB or smaller.');
      return;
    }

    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await apiUpload<{ user: UserProfile; avatarUrl?: string }>(
        '/api/me/avatar',
        formData,
        'POST',
      );
      setAvatarUrl(res.avatarUrl || res.user.avatarUrl || null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to upload profile photo.',
      );
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = displayName.trim();
    const cleanedUsername = username.trim().toLowerCase().replace(/^@+/, '');

    if (trimmedName.length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (!/^[a-z0-9_]{3,30}$/.test(cleanedUsername)) {
      setError(
        'Username must be 3–30 characters using lowercase letters, numbers, or underscores.',
      );
      return;
    }
    if (usernameStatus === 'taken') {
      setError('That username is already taken. Please choose another.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ user?: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: trimmedName,
          username: cleanedUsername,
          bio: bio.trim(),
          isPrivate,
          profileSetupCompleted: true,
        }),
      });
      if (!res?.user || typeof res.user.id !== 'number') {
        throw new Error('Profile saved, but could not refresh your account. Please reload the page.');
      }
      onComplete(res.user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save profile setup.',
      );
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-[#111318] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#0866FF] dark:focus:ring-[#60A5FA] focus:border-transparent transition-colors';

  return (
    <div className="min-h-screen w-full bg-[#07152F] text-white relative overflow-x-hidden flex flex-col">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-28 -left-24 h-80 w-80 rounded-full bg-[#0866FF]/22 blur-[110px]" />
        <div className="absolute -bottom-28 -right-24 h-80 w-80 rounded-full bg-[#6428E8]/24 blur-[110px]" />
      </div>

      <header className="relative z-10 w-full max-w-3xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between gap-4">
        <BrandLogo variant="light" size="sm" />
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold text-[#CBD5E1] hover:text-white hover:bg-white/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-5 pb-12 pt-2 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.35 }}
          className="w-full max-w-xl rounded-3xl bg-[#FFFFFF] dark:bg-[#111115] text-[#111318] dark:text-white border border-[#DFDDD5] dark:border-[#27272A] p-6 sm:p-8 shadow-2xl space-y-6"
        >
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA]">
              Final Step · Profile Setup
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Set up your Deep Connect profile
            </h1>
            <p className="text-sm text-[#525763] dark:text-[#A1A1AA]">
              Personalize how people discover and connect with you across chats, posts, and communities.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Profile Photo Upload */}
            <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-[#F4F3EF] dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A]">
              <div className="relative shrink-0">
                <UserAvatar
                  name={displayName || user.displayName || 'DC'}
                  avatarUrl={avatarUrl}
                  size="xl"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Upload profile photo"
                  className="absolute -bottom-1 -right-1 h-9 w-9 rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8] text-white shadow-lg flex items-center justify-center ring-2 ring-white dark:ring-[#18181D] hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handlePhotoSelected}
                  className="hidden"
                />
              </div>

              <div className="text-center sm:text-left space-y-1.5 flex-1">
                <p className="text-sm font-semibold text-[#111318] dark:text-white">
                  Profile Photo
                </p>
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                  Upload a crisp photo (JPG, PNG, or WebP up to 5 MB). You can update this anytime.
                </p>
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  {uploadingPhoto
                    ? 'Uploading photo...'
                    : avatarUrl
                      ? 'Change profile photo'
                      : 'Upload profile photo'}
                </button>
              </div>
            </div>

            {/* Display Name */}
            <div className="space-y-1.5">
              <label
                htmlFor="setup-display-name"
                className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
              >
                Display Name
              </label>
              <input
                id="setup-display-name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="How your name appears across Deep Connect"
                className={inputClass}
              />
            </div>

            {/* Username with Live Availability Check */}
            <div className="space-y-1.5">
              <label
                htmlFor="setup-username"
                className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
              >
                Username
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-[#525763] dark:text-[#A1A1AA]">
                  @
                </span>
                <input
                  id="setup-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={30}
                  value={username}
                  onChange={(e) =>
                    setUsername(
                      e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                    )
                  }
                  placeholder="your_handle"
                  className={`${inputClass} pl-8 pr-10 font-mono`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {usernameStatus === 'checking' && (
                    <Loader2 className="w-4 h-4 animate-spin text-[#0866FF]" />
                  )}
                  {usernameStatus === 'available' && (
                    <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  )}
                  {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                    <AlertCircle className="w-4 h-4 text-rose-500" />
                  )}
                </span>
              </div>
              {usernameFeedback && (
                <p
                  className={`text-xs ${
                    usernameStatus === 'available'
                      ? 'text-teal-700 dark:text-teal-400'
                      : usernameStatus === 'taken' || usernameStatus === 'invalid'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-[#525763] dark:text-[#A1A1AA]'
                  }`}
                >
                  {usernameFeedback}
                </p>
              )}
            </div>

            {/* Optional Bio */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="setup-bio"
                  className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]"
                >
                  Bio{' '}
                  <span className="font-normal text-[#525763] dark:text-[#71717A]">
                    (optional)
                  </span>
                </label>
                <span className="text-[11px] font-mono tabular-nums text-[#525763] dark:text-[#A1A1AA]">
                  {bio.length}/280
                </span>
              </div>
              <textarea
                id="setup-bio"
                rows={3}
                maxLength={280}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell people a little about yourself, your work, or your interests..."
                className={`${inputClass} resize-none py-2.5`}
              />
            </div>

            {/* Profile Privacy Selection */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#111318] dark:text-[#E4E4E7]">
                Profile Privacy
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setIsPrivate(false)}
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    !isPrivate
                      ? 'border-[#0866FF] bg-[#0866FF]/8 dark:bg-[#0866FF]/15 ring-1 ring-[#0866FF]'
                      : 'border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/50 dark:bg-[#18181D] hover:border-[#0866FF]/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111318] dark:text-white">
                      <Globe className="w-4 h-4 text-[#0866FF] dark:text-[#60A5FA]" />
                      Public Profile
                    </span>
                    {!isPrivate && (
                      <UserCheck className="w-4 h-4 text-[#0866FF] dark:text-[#60A5FA]" />
                    )}
                  </div>
                  <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                    Anyone on Deep Connect can find your profile, posts, and follow you directly.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPrivate(true)}
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    isPrivate
                      ? 'border-[#6428E8] bg-[#6428E8]/8 dark:bg-[#6428E8]/15 ring-1 ring-[#6428E8]'
                      : 'border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/50 dark:bg-[#18181D] hover:border-[#6428E8]/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111318] dark:text-white">
                      <Lock className="w-4 h-4 text-[#6428E8] dark:text-[#A78BFA]" />
                      Private Profile
                    </span>
                    {isPrivate && (
                      <UserCheck className="w-4 h-4 text-[#6428E8] dark:text-[#A78BFA]" />
                    )}
                  </div>
                  <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                    Approve follow requests before people can view your posts and stories.
                  </p>
                </button>
              </div>
            </div>

            {/* Complete Profile Setup CTA */}
            <motion.button
              type="submit"
              disabled={saving || uploadingPhoto || usernameStatus === 'taken'}
              whileHover={prefersReducedMotion ? undefined : { scale: 1.01 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
              className="w-full min-h-[50px] py-3 px-5 rounded-xl text-sm sm:text-base font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 shadow-[0_10px_28px_rgba(8,102,255,0.32)] inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Completing Setup...
                </>
              ) : (
                <>
                  Complete Profile Setup
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </motion.button>
          </form>
        </motion.div>
      </main>
    </div>
  );
};
