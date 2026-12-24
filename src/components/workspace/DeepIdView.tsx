import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  BadgeCheck,
  Check,
  Copy,
  Download,
  ExternalLink,
  QrCode,
  Shield,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { UserAvatar } from '../BrandLogo.tsx';
import type { UserProfile, VerificationRequestItem } from '../../types/deepconnect.ts';

interface DeepIdViewProps {
  currentUser: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}

export const DeepIdView: React.FC<DeepIdViewProps> = ({ currentUser, onUserUpdated }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Unique Username management
  const [usernameInput, setUsernameInput] = useState(currentUser.username);
  const [usernameCheck, setUsernameCheck] = useState<{
    checked: boolean;
    available: boolean;
    reason?: string;
  } | null>(null);
  const [savingUsername, setSavingUsername] = useState(false);

  // Verification status & form
  const [verificationReq, setVerificationReq] = useState<VerificationRequestItem | null>(null);
  const [category, setCategory] = useState<'creator' | 'organization' | 'public_figure' | 'community_leader'>('creator');
  const [fullName, setFullName] = useState(currentUser.displayName);
  const [proofUrl, setProofUrl] = useState(currentUser.website || '');
  const [statement, setStatement] = useState('');
  const [submittingVer, setSubmittingVer] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const profileLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?profile=${encodeURIComponent(currentUser.username)}`
      : `https://deepconnect.app/?profile=${encodeURIComponent(currentUser.username)}`;

  useEffect(() => {
    QRCode.toDataURL(profileLink, {
      width: 260,
      margin: 2,
      color: { dark: '#111115', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [profileLink]);

  const loadVerification = useCallback(async () => {
    try {
      const res = await apiFetch<{
        isVerifiedBadge: boolean;
        request: VerificationRequestItem | null;
      }>('/api/deep-id/verification');
      setVerificationReq(res.request);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadVerification();
  }, [loadVerification]);

  const handleCheckUsername = async () => {
    const clean = usernameInput.trim().toLowerCase();
    if (!clean) return;
    try {
      const res = await apiFetch<{ available: boolean; reason?: string }>(
        `/api/deep-id/check-username?username=${encodeURIComponent(clean)}`,
      );
      setUsernameCheck({ checked: true, available: res.available, reason: res.reason });
    } catch {
      setUsernameCheck({ checked: true, available: false, reason: 'Unable to check availability.' });
    }
  };

  const handleSaveUsername = async () => {
    const clean = usernameInput.trim().toLowerCase();
    if (!clean || clean === currentUser.username) return;
    setSavingUsername(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ username: clean }),
      });
      onUserUpdated(res.user);
      setNotice(`Deep ID handle updated to @${res.user.username}.`);
      setUsernameCheck(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update username.');
    } finally {
      setSavingUsername(false);
    }
  };

  const handlePrivacyToggle = async (field: 'isPrivate' | 'showOnlineStatus' | 'showReadReceipts', value: boolean) => {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value }),
      });
      onUserUpdated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update privacy setting.');
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingVer(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ request: VerificationRequestItem }>('/api/deep-id/verification', {
        method: 'POST',
        body: JSON.stringify({
          category,
          fullName: fullName.trim(),
          proofUrl: proofUrl.trim(),
          statement: statement.trim(),
        }),
      });
      setVerificationReq(res.request);
      setNotice('Verification application submitted for Deep Connect admin review.');
      setStatement('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit verification request.');
    } finally {
      setSubmittingVer(false);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `deep-id-${currentUser.username}.png`;
    a.click();
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="border-b border-[#DFDDD5] dark:border-[#27272A] pb-5">
        <h1 className="text-2xl font-bold text-[#111115] dark:text-white tracking-tight flex items-center gap-2.5">
          <QrCode className="w-6 h-6 text-[#4338CA]" />
          Deep ID
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Your unified Deep Connect digital identity: unique handle, scannable QR profile card, public link, privacy controls, and account verification.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scannable QR Profile Card */}
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 flex flex-col items-center text-center space-y-4">
          <div className="flex items-center gap-3">
            <UserAvatar name={currentUser.displayName} avatarUrl={currentUser.avatarUrl} size="lg" />
            <div className="text-left">
              <div className="flex items-center gap-1.5">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {currentUser.displayName}
                </h2>
                {currentUser.isVerifiedBadge && (
                  <BadgeCheck className="w-5 h-5 text-[#4338CA]" aria-label="Verified Deep ID" />
                )}
              </div>
              <p className="text-sm font-mono text-[#4338CA] dark:text-cyan-400">
                @{currentUser.username}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Deep Connect · {currentUser.isPrivate ? 'Private Account' : 'Public Profile'}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Deep ID QR code for @${currentUser.username}`}
                className="w-52 h-52"
              />
            ) : (
              <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400">
                Generating QR…
              </div>
            )}
          </div>

          <div className="w-full rounded-xl bg-slate-50 dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A] px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono text-slate-700 dark:text-slate-200">
            <span className="truncate">{profileLink}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(profileLink);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 1800);
              }}
              className="p-1.5 text-[#4338CA] shrink-0"
              title="Copy profile link"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex flex-wrap gap-2 w-full">
            <button
              type="button"
              onClick={handleDownloadQr}
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Download QR Card
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(profileLink);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 1800);
              }}
              className="min-h-[42px] px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              {copiedLink ? 'Link Copied' : 'Share Link'}
            </button>
          </div>
        </div>

        {/* Handle, Privacy & Verification */}
        <div className="space-y-5">
          {/* Unique Username */}
          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Unique @Username</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => {
                  setUsernameInput(e.target.value);
                  setUsernameCheck(null);
                }}
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm font-mono text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => void handleCheckUsername()}
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Check
              </button>
              <button
                type="button"
                disabled={savingUsername || usernameInput.trim().toLowerCase() === currentUser.username}
                onClick={() => void handleSaveUsername()}
                className="min-h-[42px] px-4 rounded-xl bg-[#4338CA] text-white text-xs font-medium disabled:opacity-40"
              >
                Save
              </button>
            </div>
            {usernameCheck && (
              <p
                className={`text-xs ${
                  usernameCheck.available ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {usernameCheck.available
                  ? `@${usernameInput.trim().toLowerCase()} is available.`
                  : usernameCheck.reason || 'That username is already taken.'}
              </p>
            )}
          </div>

          {/* Quick Deep ID Privacy Controls */}
          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#4338CA]" />
              Deep ID Privacy Controls
            </h2>
            {[
              {
                label: 'Private Account (approve follow requests)',
                checked: Boolean(currentUser.isPrivate),
                field: 'isPrivate' as const,
              },
              {
                label: 'Show Online & Last Seen Status',
                checked: Boolean(currentUser.showOnlineStatus),
                field: 'showOnlineStatus' as const,
              },
              {
                label: 'Send Message Read Receipts',
                checked: Boolean(currentUser.showReadReceipts),
                field: 'showReadReceipts' as const,
              },
            ].map((item) => (
              <label
                key={item.field}
                className="flex items-center justify-between gap-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => void handlePrivacyToggle(item.field, e.target.checked)}
                  className="w-4 h-4 accent-[#4338CA]"
                />
              </label>
            ))}
          </div>

          {/* Account Verification */}
          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BadgeCheck className="w-4 h-4 text-[#4338CA]" />
                Account Verification
              </h2>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {currentUser.isVerifiedBadge
                  ? 'Verified'
                  : verificationReq
                    ? `Status: ${verificationReq.status}`
                    : 'Not verified'}
              </span>
            </div>

            {currentUser.isVerifiedBadge ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-300">
                Your Deep ID is officially verified and displays the verified checkmark across profiles, chats, and Deep Live.
              </p>
            ) : verificationReq?.status === 'pending' ? (
              <div className="text-sm text-slate-600 dark:text-slate-300 space-y-1">
                <p>Your verification application ({verificationReq.category}) is currently under admin review.</p>
                <p className="text-xs text-slate-500">
                  Submitted on {new Date(verificationReq.createdAt).toLocaleDateString()}.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitVerification} className="space-y-3">
                {verificationReq?.status === 'rejected' && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Previous request was not approved{verificationReq.reviewerNotes ? `: ${verificationReq.reviewerNotes}` : '.'} You may reapply below.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as typeof category)}
                    className="min-h-[40px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="creator">Creator</option>
                    <option value="organization">Organization</option>
                    <option value="public_figure">Public Figure</option>
                    <option value="community_leader">Community Leader</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Legal / brand name"
                    className="min-h-[40px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <input
                  type="url"
                  value={proofUrl}
                  onChange={(e) => setProofUrl(e.target.value)}
                  placeholder="Optional official website or portfolio URL (https://…)"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
                />
                <textarea
                  rows={2}
                  required
                  minLength={10}
                  value={statement}
                  onChange={(e) => setStatement(e.target.value)}
                  placeholder="Briefly describe why your account should be verified…"
                  className="w-full p-2.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={submittingVer}
                  className="w-full min-h-[42px] rounded-xl bg-[#111115] dark:bg-[#4338CA] text-white text-xs font-medium disabled:opacity-50"
                >
                  {submittingVer ? 'Submitting…' : 'Request Deep ID Verification'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
