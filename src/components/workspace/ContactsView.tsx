import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Flag,
  MessageSquare,
  Phone,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { UserAvatar } from '../BrandLogo.tsx';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type {
  ConversationSummary,
  DirectoryUser,
  FollowRequestItem,
} from '../../types/deepconnect.ts';

interface ContactsViewProps {
  users: DirectoryUser[];
  loading: boolean;
  onSearch: (q: string) => void;
  onStartDirectChat: (userId: number) => Promise<ConversationSummary | null>;
  onRefreshDirectory: () => Promise<void>;
  onOpenProfile?: (userId: number) => void;
  onStartCall?: (params: {
    targetUser: { id: number; displayName: string; username: string; avatarUrl?: string };
    callType: 'voice' | 'video';
  }) => void;
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  users,
  loading,
  onSearch,
  onStartDirectChat,
  onRefreshDirectory,
  onOpenProfile,
  onStartCall,
}) => {
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reportingUser, setReportingUser] = useState<DirectoryUser | null>(null);
  const [reportReason, setReportReason] = useState('Spam or unwanted solicitation');
  const [reportDetails, setReportDetails] = useState('');

  // Follow statuses & incoming pending requests
  const [followStates, setFollowStates] = useState<Record<number, 'none' | 'pending' | 'accepted'>>({});
  const [requests, setRequests] = useState<FollowRequestItem[]>([]);
  const [suggested, setSuggested] = useState<DirectoryUser[]>([]);

  // Explicit-permission Contact Discovery
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [discoveryConsent, setDiscoveryConsent] = useState(false);
  const [discoveryInput, setDiscoveryInput] = useState('');
  const [discoveryMatches, setDiscoveryMatches] = useState<DirectoryUser[] | null>(null);

  const loadSocialMeta = useCallback(async () => {
    try {
      const [reqRes, sugRes] = await Promise.all([
        apiFetch<{ requests?: FollowRequestItem[] }>('/api/follows/requests'),
        apiFetch<{ users?: DirectoryUser[]; suggested?: DirectoryUser[] }>('/api/users/suggested'),
      ]);
      setRequests(Array.isArray(reqRes.requests) ? reqRes.requests : []);
      const suggestedList = Array.isArray(sugRes.users)
        ? sugRes.users
        : Array.isArray(sugRes.suggested)
          ? sugRes.suggested
          : [];
      setSuggested(suggestedList);
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    void loadSocialMeta();
  }, [loadSocialMeta]);

  const handleSearchChange = (value: string) => {
    setQuery(value);
    onSearch(value);
  };

  const handleMessageClick = async (userId: number) => {
    setBusyId(userId);
    setNotice(null);
    try {
      await onStartDirectChat(userId);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to start chat.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFollow = async (u: DirectoryUser) => {
    setBusyId(u.id);
    setNotice(null);
    try {
      const res = await apiFetch<{
        followStatus?: 'none' | 'pending' | 'accepted';
        status?: 'none' | 'pending' | 'accepted';
      }>(`/api/users/${u.id}/follow`, { method: 'POST' });
      const nextStatus = res.followStatus ?? res.status ?? 'none';
      setFollowStates((prev) => ({ ...prev, [u.id]: nextStatus }));
      setNotice(
        nextStatus === 'accepted'
          ? `You are now following ${u.displayName}.`
          : nextStatus === 'pending'
            ? `Follow request sent to ${u.displayName}.`
            : `Unfollowed ${u.displayName}.`,
      );
      void loadSocialMeta();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to update follow status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleFollowRequestAction = async (
    requestId: number,
    action: 'accept' | 'decline',
  ) => {
    try {
      await apiFetch(`/api/follows/requests/${requestId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      setRequests((prev) => prev.filter((r) => r.id !== requestId));
      setNotice(action === 'accept' ? 'Follow request accepted.' : 'Follow request declined.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to update follow request.');
    }
  };

  const handleToggleBlock = async (u: DirectoryUser) => {
    setBusyId(u.id);
    setNotice(null);
    try {
      if (u.isBlocked) {
        await apiFetch(`/api/blocks/${u.id}`, { method: 'DELETE' });
        setNotice(`${u.displayName} has been unblocked.`);
      } else {
        await apiFetch('/api/blocks', {
          method: 'POST',
          body: JSON.stringify({ userId: u.id }),
        });
        setNotice(`${u.displayName} has been blocked.`);
      }
      await onRefreshDirectory();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingUser) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          reportedUserId: reportingUser.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      setNotice(`Report regarding ${reportingUser.displayName} submitted.`);
      setReportingUser(null);
      setReportDetails('');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to submit report.');
    }
  };

  const handleRunDiscovery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!discoveryConsent) return;
    const tokens = discoveryInput
      .split(/[\n,;]+/)
      .map((s) => s.trim().replace(/^@/, '').toLowerCase())
      .filter(Boolean);
    if (tokens.length === 0) {
      setDiscoveryMatches([]);
      return;
    }
    const tokenSet = new Set(tokens);
    const matched = users.filter(
      (u) =>
        !u.isBlocked &&
        (tokenSet.has(u.username.toLowerCase()) ||
          tokenSet.has(u.displayName.toLowerCase())),
    );
    setDiscoveryMatches(matched);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#09090B] p-5 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#111115] dark:text-white">
              Contacts & People
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Find people by username, manage follow requests, call contacts, or discover friends with explicit permission.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search by name, @username, or phone..."
                className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111115] text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setDiscoveryOpen(true);
                setDiscoveryMatches(null);
              }}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-[#111115] dark:text-white bg-white dark:bg-[#111115] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
            >
              <Users className="w-4 h-4 text-[#4338CA]" />
              Contact Discovery
            </button>
          </div>
        </div>

        {notice && (
          <div className="p-3.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-sm text-[#111115] dark:text-blue-100 flex items-center justify-between">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Pending Follow Requests */}
        {requests.length > 0 && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-[#111115] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white">
              Pending Follow Requests ({requests.length})
            </h3>
            <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(req.follower.id)}
                    className="flex items-center gap-3 text-left cursor-pointer"
                  >
                    <UserAvatar
                      name={req.follower.displayName}
                      avatarUrl={req.follower.avatarUrl}
                      size="sm"
                    />
                    <div>
                      <p className="text-sm font-semibold text-[#111115] dark:text-white">
                        {req.follower.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        @{req.follower.username} · {formatRelativeTime(req.createdAt)}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleFollowRequestAction(req.id, 'accept')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFollowRequestAction(req.id, 'decline')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Suggested Friends Strip */}
        {suggested.length > 0 && !query.trim() && (
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                Suggested Connections
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                People you may want to follow
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {suggested.slice(0, 6).map((s) => {
                const st =
                  followStates[s.id] ??
                  (s.followStatus as 'none' | 'pending' | 'accepted' | undefined) ??
                  'none';
                return (
                  <div
                    key={s.id}
                    className="p-3 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50/70 dark:bg-[#09090B]/60 flex items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile?.(s.id)}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <UserAvatar
                        name={s.displayName}
                        avatarUrl={s.avatarUrl}
                        size="sm"
                        presence={s.presenceStatus}
                        showPresence
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                          {s.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          @{s.username}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === s.id}
                      onClick={() => handleToggleFollow(s)}
                      className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg shrink-0 cursor-pointer ${
                        st === 'accepted'
                          ? 'bg-slate-200 dark:bg-slate-800 text-[#111115] dark:text-slate-200'
                          : st === 'pending'
                            ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                            : 'bg-[#4338CA] text-white hover:bg-[#3730A3]'
                      }`}
                    >
                      {st === 'accepted' ? 'Following' : st === 'pending' ? 'Requested' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Full Member Directory */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-32 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] animate-pulse"
              />
            ))}
          </div>
        ) : users.length === 0 ? (
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-12 text-center space-y-2">
            <p className="font-display text-base font-bold text-[#111115] dark:text-white">
              No matching contacts found
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {query
                ? 'Try searching with a different name or username.'
                : 'Other verified members will appear here automatically as they join Deep Connect.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {users.map((u) => {
              const followStatus = followStates[u.id] ?? (u.followStatus as 'none' | 'pending' | 'accepted' | undefined) ?? 'none';
              return (
                <div
                  key={u.id}
                  className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile?.(u.id)}
                      className="cursor-pointer shrink-0"
                    >
                      <UserAvatar
                        name={u.displayName}
                        avatarUrl={u.avatarUrl}
                        size="lg"
                        presence={u.presenceStatus}
                        showPresence
                      />
                    </button>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(u.id)}
                          className="font-display text-sm font-bold text-[#111115] dark:text-white hover:text-[#4338CA] truncate text-left cursor-pointer"
                        >
                          {u.displayName}
                        </button>
                        <span
                          className={`text-xs font-medium capitalize shrink-0 ${
                            u.presenceStatus === 'online'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : u.presenceStatus === 'away'
                                ? 'text-amber-600 dark:text-amber-400'
                                : u.presenceStatus === 'busy'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {u.presenceStatus || 'Offline'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{u.username}
                        {u.phoneNumber ? ` · ${u.phoneNumber}` : ''}
                        {u.lastSeenAt && u.presenceStatus === 'offline'
                          ? ` · Last seen ${formatRelativeTime(u.lastSeenAt)}`
                          : ''}
                      </p>
                      {u.bio && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 pt-0.5">
                          {u.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DFDDD5]/70 dark:border-[#27272A]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === u.id || u.isBlocked}
                        onClick={() => handleMessageClick(u.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {u.isBlocked ? 'Blocked' : 'Message'}
                      </button>

                      {!u.isBlocked && (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => handleToggleFollow(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            followStatus === 'accepted'
                              ? 'border-slate-300 dark:border-slate-700 text-[#111115] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              : 'border-blue-200 dark:border-blue-800 text-[#4338CA] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                          }`}
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {followStatus === 'accepted'
                            ? 'Following'
                            : followStatus === 'pending'
                              ? 'Requested'
                              : 'Follow'}
                        </button>
                      )}

                      {!u.isBlocked && onStartCall && (
                        <>
                          <button
                            type="button"
                            title="Voice call"
                            onClick={() =>
                              onStartCall({
                                targetUser: {
                                  id: u.id,
                                  displayName: u.displayName,
                                  username: u.username,
                                  avatarUrl: u.avatarUrl,
                                },
                                callType: 'voice',
                              })
                            }
                            className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-[#4338CA] hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Video call"
                            onClick={() =>
                              onStartCall({
                                targetUser: {
                                  id: u.id,
                                  displayName: u.displayName,
                                  username: u.username,
                                  avatarUrl: u.avatarUrl,
                                },
                                callType: 'video',
                              })
                            }
                            className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-[#4338CA] hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            <Video className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => handleToggleBlock(u)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111115] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                      >
                        {u.isBlocked ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                            Unblock
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5 text-rose-600" />
                            Block
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportingUser(u)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        Report
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit-Permission Contact Discovery Modal */}
      {discoveryOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111115] dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#4338CA]" />
                Contact Discovery
              </h3>
              <button
                type="button"
                onClick={() => setDiscoveryOpen(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Match usernames, display names, or phone numbers locally in your browser without storing external contact lists on Deep Connect servers.
            </p>
            <form onSubmit={handleRunDiscovery} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500">
                  Enter contacts manually or import from supported mobile browsers
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const nav = navigator as Navigator & {
                      contacts?: {
                        select: (
                          props: string[],
                          opts?: { multiple?: boolean },
                        ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
                      };
                    };
                    if (!nav.contacts?.select) {
                      setNotice(
                        'Device Contact Picker API is only available in supported mobile browsers. Paste usernames or phone numbers below instead.',
                      );
                      return;
                    }
                    try {
                      const picked = await nav.contacts.select(['name', 'tel'], {
                        multiple: true,
                      });
                      const entries = picked
                        .flatMap((p) => [...(p.name || []), ...(p.tel || [])])
                        .filter(Boolean);
                      if (entries.length > 0) {
                        setDiscoveryInput(entries.join(', '));
                        setDiscoveryConsent(true);
                      }
                    } catch {
                      // user cancelled
                    }
                  }}
                  className="text-[11px] font-semibold text-[#4338CA] hover:underline cursor-pointer shrink-0"
                >
                  Pick from Device
                </button>
              </div>
              <textarea
                rows={3}
                value={discoveryInput}
                onChange={(e) => setDiscoveryInput(e.target.value)}
                placeholder="Paste usernames, names, or phone numbers separated by commas or new lines..."
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
              />
              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={discoveryConsent}
                  onChange={(e) => setDiscoveryConsent(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  I explicitly grant permission to match the entries above against public Deep Connect accounts. Entries are never persisted.
                </span>
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDiscoveryOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={!discoveryConsent}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Find Matches
                </button>
              </div>
            </form>

            {discoveryMatches !== null && (
              <div className="pt-3 border-t border-[#DFDDD5] dark:border-[#27272A] space-y-2 max-h-52 overflow-y-auto">
                {discoveryMatches.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No matching registered accounts were found for those entries.
                  </p>
                ) : (
                  discoveryMatches.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#09090B]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar name={m.displayName} avatarUrl={m.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                            {m.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">@{m.username}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDiscoveryOpen(false);
                          void handleMessageClick(m.id);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#4338CA] rounded-lg cursor-pointer"
                      >
                        Connect
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportingUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111115] dark:text-white">
                Report {reportingUser.displayName}
              </h3>
              <button
                type="button"
                onClick={() => setReportingUser(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reason
                </label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                >
                  <option>Spam or unwanted solicitation</option>
                  <option>Harassment or abusive behavior</option>
                  <option>Impersonation or fake identity</option>
                  <option>Other policy violation</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Details
                </label>
                <textarea
                  rows={4}
                  required
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe the issue..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportingUser(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
