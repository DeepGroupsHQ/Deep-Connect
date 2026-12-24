import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  BookOpen,
  Check,
  Copy,
  Edit3,
  Flag,
  KeyRound,
  Lock,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { UserAvatar } from '../BrandLogo.tsx';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type {
  CommunityDetailData,
  CommunityHubItem,
  UserProfile,
} from '../../types/deepconnect.ts';

interface CommunitiesViewProps {
  currentUser: UserProfile;
  onOpenGroupChat: (conversationId: number) => void;
  autoOpenCreateToken?: number;
}

interface CircleJoinRequestItem {
  id: number;
  userId: number;
  message: string;
  status: string;
  createdAt: string;
  user: {
    id: number;
    displayName: string;
    username: string;
    avatarUrl: string;
  };
}

const CIRCLE_TYPES: Array<{ id: 'all' | 'private' | 'family' | 'friends' | 'professional'; label: string }> = [
  { id: 'all', label: 'All Circles' },
  { id: 'private', label: 'Private' },
  { id: 'family', label: 'Family' },
  { id: 'friends', label: 'Friends' },
  { id: 'professional', label: 'Professional' },
];

export const CommunitiesView: React.FC<CommunitiesViewProps> = ({
  currentUser,
  onOpenGroupChat,
  autoOpenCreateToken,
}) => {
  const [communities, setCommunities] = useState<CommunityHubItem[]>([]);
  const [circleFilter, setCircleFilter] = useState<'all' | 'private' | 'family' | 'friends' | 'professional'>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CommunityDetailData | null>(null);
  const [detailTab, setDetailTab] = useState<'groups' | 'announcements' | 'members' | 'rules' | 'requests'>('groups');
  const [joinRequests, setJoinRequests] = useState<CircleJoinRequestItem[]>([]);
  const [search, setSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Deep Circle Modal
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (autoOpenCreateToken && autoOpenCreateToken > 0) {
      setCreateOpen(true);
    }
  }, [autoOpenCreateToken]);
  const [commName, setCommName] = useState('');
  const [commDesc, setCommDesc] = useState('');
  const [commCat, setCommCat] = useState('Technology');
  const [commCircleType, setCommCircleType] = useState<'private' | 'family' | 'friends' | 'professional'>('private');
  const [commIsPrivate, setCommIsPrivate] = useState(false);
  const [commRequireApproval, setCommRequireApproval] = useState(false);
  const [commCoverUrl, setCommCoverUrl] = useState('');
  const [commRules, setCommRules] = useState('');

  // Edit Community Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editIsPrivate, setEditIsPrivate] = useState(false);
  const [editRequireApproval, setEditRequireApproval] = useState(false);

  // Report Community Modal
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or misleading content');
  const [reportDetails, setReportDetails] = useState('');

  // Join by Invite Code Modal
  const [joinCodeOpen, setJoinCodeOpen] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState('');

  // Add Group Modal
  const [addGroupOpen, setAddGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');

  // New Announcement Form
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPin, setAnnPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadCommunities = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    try {
      const url = q.trim()
        ? `/api/communities-hub?q=${encodeURIComponent(q.trim())}`
        : '/api/communities-hub';
      const data = await apiFetch<{ communities: CommunityHubItem[] }>(url);
      setCommunities(data.communities || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load communities.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: number) => {
    setLoadingDetail(true);
    try {
      const data = await apiFetch<CommunityDetailData>(`/api/communities-hub/${id}`);
      setDetail(data);
      if (data.community.myRole === 'owner' || data.community.myRole === 'admin') {
        try {
          const reqRes = await apiFetch<{ requests: CircleJoinRequestItem[] }>(
            `/api/circles/${id}/requests`,
          );
          setJoinRequests(reqRes.requests || []);
        } catch {
          setJoinRequests([]);
        }
      } else {
        setJoinRequests([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load circle details.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadCommunities();
  }, [loadCommunities]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
      setJoinRequests([]);
    }
  }, [selectedId, loadDetail]);

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ community: { id: number } }>('/api/communities-hub', {
        method: 'POST',
        body: JSON.stringify({
          name: commName.trim(),
          description: commDesc.trim(),
          category: commCat,
          circleType: commCircleType,
          isPrivate: commIsPrivate,
          requireApproval: commRequireApproval,
          coverImageUrl: commCoverUrl.trim(),
          rulesText: commRules.trim(),
        }),
      });
      setCommName('');
      setCommDesc('');
      setCommCoverUrl('');
      setCommRules('');
      setCreateOpen(false);
      setNotice('Community created successfully.');
      await loadCommunities(search);
      setSelectedId(res.community.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create community.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditCommunityModal = () => {
    if (!detail) return;
    setEditName(detail.community.name);
    setEditDesc(detail.community.description || '');
    setEditCat(detail.community.category || 'Technology');
    setEditCoverUrl(detail.community.coverImageUrl || '');
    setEditAvatarUrl(detail.community.avatarUrl || '');
    setEditRules(detail.community.rulesText || '');
    setEditIsPrivate(Boolean(detail.community.isPrivate));
    setEditRequireApproval(Boolean(detail.community.requireApproval));
    setEditOpen(true);
  };

  const handleSaveCommunityEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !editName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/communities-hub/${detail.community.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          category: editCat.trim() || 'Technology',
          coverImageUrl: editCoverUrl.trim(),
          avatarUrl: editAvatarUrl.trim(),
          rulesText: editRules.trim(),
          isPrivate: editIsPrivate,
          requireApproval: editRequireApproval,
        }),
      });
      setEditOpen(false);
      setNotice('Community profile and rules updated.');
      await Promise.all([loadDetail(detail.community.id), loadCommunities(search)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save community changes.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReportCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          communityId: detail.community.id,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      setReportOpen(false);
      setReportDetails('');
      setNotice('Community report submitted to Trust & Safety.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBlockMember = async (targetUserId: number, displayName: string) => {
    setError(null);
    try {
      await apiFetch('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId }),
      });
      setNotice(`Blocked ${displayName}. You will no longer receive messages or calls from them.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to block user.');
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCodeInput.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ communityId: number; name: string }>(
        '/api/communities-hub/join-code',
        {
          method: 'POST',
          body: JSON.stringify({ inviteCode: inviteCodeInput.trim() }),
        },
      );
      setInviteCodeInput('');
      setJoinCodeOpen(false);
      setNotice(`Joined ${res.name}!`);
      await loadCommunities(search);
      setSelectedId(res.communityId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid invite code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinLeave = async (c: CommunityHubItem) => {
    setError(null);
    try {
      if (c.isJoined) {
        await apiFetch(`/api/communities-hub/${c.id}/leave`, { method: 'DELETE' });
      } else if (c.requireApproval || c.isPrivate) {
        await apiFetch(`/api/circles/${c.id}/request-join`, {
          method: 'POST',
          body: JSON.stringify({ message: `Hi, I would like to join ${c.name}.` }),
        });
        setNotice('Join request submitted to circle admins for approval.');
      } else {
        await apiFetch(`/api/communities-hub/${c.id}/join`, { method: 'POST' });
      }
      await loadCommunities(search);
      if (selectedId === c.id) await loadDetail(c.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update membership.');
    }
  };

  const handleDecideJoinRequest = async (requestId: number, action: 'approve' | 'reject') => {
    if (!detail) return;
    setError(null);
    try {
      await apiFetch(`/api/circles/${detail.community.id}/requests/${requestId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      setNotice(action === 'approve' ? 'Member approved and added to circle.' : 'Join request declined.');
      await Promise.all([loadDetail(detail.community.id), loadCommunities(search)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process join request.');
    }
  };

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !groupName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/communities-hub/${detail.community.id}/groups`, {
        method: 'POST',
        body: JSON.stringify({ name: groupName.trim(), description: groupDesc.trim() }),
      });
      setGroupName('');
      setGroupDesc('');
      setAddGroupOpen(false);
      await Promise.all([loadDetail(detail.community.id), loadCommunities(search)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add group.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenOrJoinGroup = async (convId: number, isMember: boolean) => {
    if (!detail) return;
    if (!isMember) {
      try {
        await apiFetch(
          `/api/communities-hub/${detail.community.id}/groups/${convId}/join`,
          { method: 'POST' },
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to join group.');
        return;
      }
    }
    onOpenGroupChat(convId);
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !annTitle.trim() || !annBody.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/communities-hub/${detail.community.id}/announcements`, {
        method: 'POST',
        body: JSON.stringify({ title: annTitle.trim(), body: annBody.trim(), isPinned: annPin }),
      });
      setAnnTitle('');
      setAnnBody('');
      setAnnPin(false);
      setNotice('Announcement broadcast to all community members.');
      await loadDetail(detail.community.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to post announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePinAnnouncement = async (annId: number, currentPinned: boolean) => {
    if (!detail) return;
    try {
      await apiFetch(
        `/api/communities-hub/${detail.community.id}/announcements/${annId}/pin`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isPinned: !currentPinned }),
        },
      );
      await loadDetail(detail.community.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update pin state.');
    }
  };

  const handleMemberAction = async (
    targetUserId: number,
    action: 'promote' | 'promote_mod' | 'demote' | 'remove',
  ) => {
    if (!detail) return;
    try {
      await apiFetch(
        `/api/communities-hub/${detail.community.id}/members/${targetUserId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action }),
        },
      );
      await loadDetail(detail.community.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update member.');
    }
  };

  const isAdmin =
    detail && (detail.community.myRole === 'owner' || detail.community.myRole === 'admin');
  const canModerate =
    detail &&
    (detail.community.myRole === 'owner' ||
      detail.community.myRole === 'admin' ||
      detail.community.myRole === 'moderator');

  return (
    <div className="h-full flex bg-[#F4F3EF] dark:bg-[#09090B] overflow-hidden">
      {/* Left Communities List */}
      <aside
        className={`${
          selectedId ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 flex-col border-r border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] shrink-0`}
      >
        <div className="p-4 border-b border-[#DFDDD5] dark:border-[#27272A] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#111115] dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-[#4338CA]" />
              Deep Circle
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setJoinCodeOpen(true)}
                title="Join via invite code"
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Circle
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                void loadCommunities(e.target.value);
              }}
              placeholder="Search circles & communities..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#09090B] text-[#111115] dark:text-white"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {CIRCLE_TYPES.map((ct) => (
              <button
                key={ct.id}
                type="button"
                onClick={() => setCircleFilter(ct.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  circleFilter === ct.id
                    ? 'bg-[#4338CA] text-white'
                    : 'bg-slate-100 dark:bg-[#09090B] text-slate-600 dark:text-slate-300'
                }`}
              >
                {ct.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]/80">
          {loading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : communities.filter((c) => circleFilter === 'all' || (c.circleType || 'public') === circleFilter).length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#111115] dark:text-white">
                No matching circles yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create a private, family, friends, or professional Deep Circle with unified announcements.
              </p>
            </div>
          ) : (
            communities
              .filter((c) => circleFilter === 'all' || (c.circleType || 'public') === circleFilter)
              .map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`p-3.5 flex items-center justify-between gap-3 cursor-pointer ${
                  selectedId === c.id
                    ? 'bg-blue-50/80 dark:bg-[#4338CA]/20'
                    : 'hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar name={c.name} avatarUrl={c.avatarUrl} size="md" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#111115] dark:text-white truncate flex items-center gap-1">
                      {c.isPrivate && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                      <span className="truncate">{c.name}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate capitalize">
                      {c.circleType || 'community'} · {c.description || c.category}
                    </p>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      {c.groupsCount} groups · {c.membersCount} members
                    </p>
                  </div>
                </div>
                {c.isJoined ? (
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                    Joined
                  </span>
                ) : c.hasPendingRequest ? (
                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                    Pending
                  </span>
                ) : null}
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Right Community Hub Detail */}
      <section className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {error && (
          <div className="m-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="m-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-200 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {!selectedId ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#111115] via-[#4338CA] to-[#06B6D4] text-white flex items-center justify-center">
              <Users className="w-7 h-7" />
            </div>
            <h3 className="font-display text-xl font-bold text-[#111115] dark:text-white">
              Deep Connect Communities
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md">
              Organize multiple topic groups under one umbrella, send admin-only announcements, and invite members with a shareable invite code.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg cursor-pointer"
              >
                Create Community
              </button>
              <button
                type="button"
                onClick={() => setJoinCodeOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-[#111115] dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Join with Invite Code
              </button>
            </div>
          </div>
        ) : loadingDetail || !detail ? (
          <div className="flex-1 p-8 text-center text-xs text-slate-400">
            Loading community hub...
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* Community Banner */}
            <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] overflow-hidden">
              <div className="h-28 sm:h-36 w-full relative bg-gradient-to-r from-[#07152F] via-[#0866FF] to-[#6428E8]">
                {detail.community.coverImageUrl && (
                  <img
                    src={detail.community.coverImageUrl}
                    alt={`${detail.community.name} cover`}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="md:hidden text-xs font-semibold text-[#0866FF] cursor-pointer"
                  >
                    ← Back
                  </button>
                  <UserAvatar
                    name={detail.community.name}
                    avatarUrl={detail.community.avatarUrl}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                      {detail.community.isPrivate && <Lock className="w-4 h-4 text-amber-500 shrink-0" />}
                      <span className="truncate">{detail.community.name}</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {detail.community.category} · {detail.community.membersCount} members ·{' '}
                      {detail.community.groupsCount} groups
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(detail.community.inviteCode);
                      setNotice(`Copied invite code: ${detail.community.inviteCode}`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold text-[#111115] dark:text-white bg-slate-100 dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] rounded-lg cursor-pointer"
                    title="Copy community invite code"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#0866FF]" />
                    {detail.community.inviteCode}
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={openEditCommunityModal}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  )}

                  {detail.community.myRole !== 'owner' && (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(detail.community.hasPendingRequest && !detail.community.isJoined)}
                        onClick={() => void handleJoinLeave(detail.community)}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 ${
                          detail.community.isJoined
                            ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            : 'bg-[#0866FF] text-white'
                        }`}
                      >
                        {detail.community.isJoined
                          ? 'Leave'
                          : detail.community.hasPendingRequest
                            ? 'Pending'
                            : detail.community.requireApproval || detail.community.isPrivate
                              ? 'Request Join'
                              : 'Join'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        title="Report community"
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {detail.community.description && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {detail.community.description}
                </p>
              )}

              {/* Sub-tabs */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#DFDDD5]/70 dark:border-[#27272A]">
                {[
                  { id: 'groups' as const, label: `Groups (${detail.groups.length})` },
                  {
                    id: 'announcements' as const,
                    label: `Announcements (${detail.announcements.length})`,
                  },
                  { id: 'members' as const, label: `Members (${detail.members.length})` },
                  { id: 'rules' as const, label: 'Rules' },
                  ...(isAdmin
                    ? [{ id: 'requests' as const, label: `Join Requests (${joinRequests.length})` }]
                    : []),
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      detailTab === t.id
                        ? 'bg-[#0866FF] text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              </div>
            </div>

            {/* TAB: GROUPS */}
            {detailTab === 'groups' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                    Linked Community Groups
                  </h4>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setAddGroupOpen(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4338CA] rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Group
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {detail.groups.map((grp) => (
                    <div
                      key={grp.id}
                      className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar name={grp.name} avatarUrl={grp.avatarUrl} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#111115] dark:text-white truncate">
                            {grp.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {grp.description || `${grp.membersCount} participants`}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!detail.community.isJoined}
                        onClick={() => void handleOpenOrJoinGroup(grp.id, grp.isMember)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#111115] dark:bg-[#4338CA] hover:opacity-90 rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {grp.isMember ? 'Open Chat' : 'Join Group'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: ANNOUNCEMENTS */}
            {detailTab === 'announcements' && (
              <div className="space-y-4">
                {canModerate && (
                  <form
                    onSubmit={handlePublishAnnouncement}
                    className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3"
                  >
                    <p className="text-xs font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                      <Megaphone className="w-4 h-4 text-[#0866FF]" />
                      Post Community Announcement
                    </p>
                    <input
                      type="text"
                      required
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Announcement headline..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                    />
                    <textarea
                      rows={2}
                      required
                      value={annBody}
                      onChange={(e) => setAnnBody(e.target.value)}
                      placeholder="Write details for all community members..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={annPin}
                          onChange={(e) => setAnnPin(e.target.checked)}
                          className="accent-[#0866FF]"
                        />
                        Pin to top
                      </label>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0866FF] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        Broadcast to Community
                      </button>
                    </div>
                  </form>
                )}

                {detail.announcements.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                    No announcements have been broadcast yet.
                  </p>
                ) : (
                  detail.announcements.map((a) => (
                    <div
                      key={a.id}
                      className={`rounded-xl border p-4 space-y-2 ${
                        a.isPinned
                          ? 'border-[#0866FF]/50 bg-blue-50/40 dark:bg-[#0866FF]/10'
                          : 'border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0866FF]">
                            {a.author?.displayName || 'Community Admin'}
                          </span>
                          {a.isPinned && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0866FF]/15 text-[#0866FF] dark:text-blue-300 text-[10px] font-bold">
                              <Pin className="w-2.5 h-2.5" /> Pinned
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span>{formatRelativeTime(a.createdAt)}</span>
                          {canModerate && (
                            <button
                              type="button"
                              onClick={() => void handleTogglePinAnnouncement(a.id, Boolean(a.isPinned))}
                              className="text-[11px] font-semibold text-slate-500 hover:text-[#0866FF] cursor-pointer"
                              title={a.isPinned ? 'Unpin announcement' : 'Pin announcement'}
                            >
                              {a.isPinned ? 'Unpin' : 'Pin'}
                            </button>
                          )}
                        </div>
                      </div>
                      <h5 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                        {a.title}
                      </h5>
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {a.body}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB: RULES */}
            {detailTab === 'rules' && (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-[#0866FF]" />
                    Community Rules & Moderation Policy
                  </h4>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={openEditCommunityModal}
                      className="text-xs font-semibold text-[#0866FF] hover:underline cursor-pointer"
                    >
                      Edit Rules
                    </button>
                  )}
                </div>
                {detail.community.rulesText ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {detail.community.rulesText}
                  </p>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                    <p>1. Be respectful and constructive in all topic groups.</p>
                    <p>2. No spam, harassment, or unauthorized promotions.</p>
                    <p>3. Follow Deep Connect Trust & Safety guidelines.</p>
                  </div>
                )}
              </div>
            )}

            {/* TAB: MEMBERS */}
            {detailTab === 'members' && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search members by name, username, or role..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111115] text-[#111115] dark:text-white"
                  />
                </div>
                <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                  {detail.members
                    .filter((m) => {
                      const q = memberSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        m.displayName.toLowerCase().includes(q) ||
                        m.username.toLowerCase().includes(q) ||
                        m.role.toLowerCase().includes(q)
                      );
                    })
                    .map((m) => (
                      <div
                        key={m.id}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            name={m.displayName}
                            avatarUrl={m.avatarUrl}
                            size="sm"
                            presence={m.presenceStatus}
                            showPresence
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#111115] dark:text-white truncate">
                              {m.displayName} {m.id === currentUser.id ? '(You)' : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 capitalize">
                              @{m.username} · {m.role}
                            </p>
                          </div>
                        </div>

                        {m.id !== currentUser.id && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isAdmin && m.role !== 'owner' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleMemberAction(
                                      m.id,
                                      m.role === 'admin' ? 'demote' : 'promote',
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  <Shield className="w-3 h-3 text-[#0866FF]" />
                                  {m.role === 'admin' ? 'Demote' : 'Admin'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleMemberAction(
                                      m.id,
                                      m.role === 'moderator' ? 'demote' : 'promote_mod',
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  {m.role === 'moderator' ? 'Remove Mod' : 'Mod'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleMemberAction(m.id, 'remove')}
                                  className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md cursor-pointer"
                                  title="Remove member"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleBlockMember(m.id, m.displayName)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                              title={`Block ${m.displayName}`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* TAB: JOIN REQUESTS (ADMIN ONLY) */}
            {detailTab === 'requests' && isAdmin && (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                {joinRequests.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No pending join requests right now.
                  </p>
                ) : (
                  joinRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={req.user.displayName}
                          avatarUrl={req.user.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#111115] dark:text-white truncate">
                            {req.user.displayName}{' '}
                            <span className="font-normal text-slate-500">@{req.user.username}</span>
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                            {req.message || 'Requested to join this circle.'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleDecideJoinRequest(req.id, 'approve')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDecideJoinRequest(req.id, 'reject')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-600 border border-rose-200 dark:border-rose-800 rounded-lg cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Decline
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Create Community Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-[#4338CA]" />
                Create Deep Circle
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCommunity} className="space-y-3.5">
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                placeholder="Circle name (e.g. Sharma Family, Founders Circle)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={commCircleType}
                  onChange={(e) =>
                    setCommCircleType(
                      e.target.value as 'private' | 'family' | 'friends' | 'professional',
                    )
                  }
                  className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                >
                  <option value="private">Private Circle</option>
                  <option value="family">Family Group</option>
                  <option value="friends">Friends Circle</option>
                  <option value="professional">Professional Network</option>
                </select>
                <input
                  type="text"
                  maxLength={40}
                  value={commCat}
                  onChange={(e) => setCommCat(e.target.value)}
                  placeholder="Category"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                />
              </div>
              <textarea
                rows={2}
                maxLength={320}
                value={commDesc}
                onChange={(e) => setCommDesc(e.target.value)}
                placeholder="Describe this community's purpose..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <input
                type="url"
                maxLength={400}
                value={commCoverUrl}
                onChange={(e) => setCommCoverUrl(e.target.value)}
                placeholder="Cover image URL (optional)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <textarea
                rows={2}
                maxLength={1500}
                value={commRules}
                onChange={(e) => setCommRules(e.target.value)}
                placeholder="Community rules & guidelines (optional)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={commIsPrivate}
                    onChange={(e) => setCommIsPrivate(e.target.checked)}
                    className="accent-[#0866FF]"
                  />
                  Private Community
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={commRequireApproval}
                    onChange={(e) => setCommRequireApproval(e.target.checked)}
                    className="accent-[#0866FF]"
                  />
                  Require Admin Approval
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0866FF] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Create Community
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Community Modal */}
      {editOpen && detail && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Edit Community Profile & Rules
              </h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCommunityEdit} className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Community name"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <input
                type="text"
                maxLength={40}
                value={editCat}
                onChange={(e) => setEditCat(e.target.value)}
                placeholder="Category"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <textarea
                rows={2}
                maxLength={320}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Description"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <input
                type="url"
                maxLength={400}
                value={editAvatarUrl}
                onChange={(e) => setEditAvatarUrl(e.target.value)}
                placeholder="Logo / Avatar URL (https://...)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <input
                type="url"
                maxLength={400}
                value={editCoverUrl}
                onChange={(e) => setEditCoverUrl(e.target.value)}
                placeholder="Cover Banner URL (https://...)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <textarea
                rows={3}
                maxLength={1500}
                value={editRules}
                onChange={(e) => setEditRules(e.target.value)}
                placeholder="Community rules..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsPrivate}
                    onChange={(e) => setEditIsPrivate(e.target.checked)}
                    className="accent-[#0866FF]"
                  />
                  Private
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editRequireApproval}
                    onChange={(e) => setEditRequireApproval(e.target.checked)}
                    className="accent-[#0866FF]"
                  />
                  Approval Required
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0866FF] rounded-lg cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Community Modal */}
      {reportOpen && detail && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                <Flag className="w-4 h-4 text-rose-500" /> Report Community
              </h3>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReportCommunity} className="space-y-3">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              >
                <option value="Spam or misleading content">Spam or misleading content</option>
                <option value="Harassment or hate speech">Harassment or hate speech</option>
                <option value="Scam or impersonation">Scam or impersonation</option>
                <option value="Unsafe or illegal activity">Unsafe or illegal activity</option>
              </select>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Additional details for Trust & Safety review..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                Submit Report
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Join by Invite Code Modal */}
      {joinCodeOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Join via Invite Code
              </h3>
              <button
                type="button"
                onClick={() => setJoinCodeOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleJoinByCode} className="space-y-3">
              <input
                type="text"
                required
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. DC-A1B2C3"
                className="w-full px-3 py-2.5 font-mono text-sm tracking-wider rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2 text-xs font-semibold text-white bg-[#0866FF] rounded-lg cursor-pointer"
              >
                Join Community
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Group to Community Modal */}
      {addGroupOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Add New Group to Community
              </h3>
              <button
                type="button"
                onClick={() => setAddGroupOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddGroup} className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name (e.g. Product Design, Events)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <input
                type="text"
                maxLength={200}
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder="Short description..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddGroupOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0866FF] rounded-lg cursor-pointer"
                >
                  Create Group
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
