import React, { useEffect, useState } from 'react';
import {
  Activity,
  BadgeCheck,
  BarChart3,
  Check,
  Cpu,
  EyeOff,
  FileText,
  Film,
  Flag,
  HardDrive,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Monitor,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { UserAvatar } from '../BrandLogo.tsx';
import { apiFetch, formatFileSize, formatRelativeTime } from '../../lib/api.ts';
import type {
  AdminAiMonitoringSummary,
  AdminAnalyticsData,
  AdminAuditLogItem,
  AdminCommentItem,
  AdminReport,
  AdminSessionItem,
  AdminStats,
  ContactInquiry,
  UserProfile,
  VerificationRequestItem,
} from '../../types/deepconnect.ts';

interface AdminDashboardViewProps {
  currentUser: UserProfile;
}

interface AdminPostItem {
  id: number;
  caption: string;
  mediaUrl: string | null;
  mediaType: string;
  category: string;
  isRemoved: boolean;
  createdAt: string;
  author: {
    id: number;
    displayName: string;
    username: string;
    avatarUrl: string;
  };
}

interface AdminReelItem {
  id: number;
  caption: string;
  videoUrl: string;
  category: string;
  viewsCount: number;
  isRemoved: boolean;
  createdAt: string;
  author: {
    id: number;
    displayName: string;
    username: string;
    avatarUrl: string;
  };
}

interface AdminChannelRow {
  id: number;
  name: string;
  handle: string;
  category: string;
  isVerified: boolean;
  isSuspended: boolean;
  createdAt: string;
}

interface AdminCommunityRow {
  id: number;
  name: string;
  category: string;
  inviteCode: string;
  isSuspended: boolean;
  createdAt: string;
}

type FounderSection =
  | 'overview'
  | 'users'
  | 'content'
  | 'platform'
  | 'analytics'
  | 'security'
  | 'settings';

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
}) => {
  const [section, setSection] = useState<FounderSection>('overview');
  const [contentView, setContentView] = useState<'reports' | 'posts' | 'reels' | 'comments'>(
    'reports',
  );
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'suspended' | 'admins'>('all');

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [reportsList, setReportsList] = useState<AdminReport[]>([]);
  const [inquiriesList, setInquiriesList] = useState<ContactInquiry[]>([]);
  const [adminPosts, setAdminPosts] = useState<AdminPostItem[]>([]);
  const [adminReels, setAdminReels] = useState<AdminReelItem[]>([]);
  const [adminComments, setAdminComments] = useState<AdminCommentItem[]>([]);
  const [adminChannels, setAdminChannels] = useState<AdminChannelRow[]>([]);
  const [adminCommunities, setAdminCommunities] = useState<AdminCommunityRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [activeSessions, setActiveSessions] = useState<AdminSessionItem[]>([]);
  const [aiMonitor, setAiMonitor] = useState<AdminAiMonitoringSummary | null>(null);
  const [aiBudgetInput, setAiBudgetInput] = useState('120');
  const [verifications, setVerifications] = useState<VerificationRequestItem[]>([]);
  const [spamEvents, setSpamEvents] = useState<
    Array<{
      id: number;
      targetType?: string;
      riskLevel?: string;
      snippet?: string;
      actionTaken?: string;
      usedAi?: boolean;
      reasons?: string | string[];
      createdAt: string;
    }>
  >([]);
  const [platformSettings, setPlatformSettings] = useState<Record<string, string>>({
    brand_name: 'Deep Connect',
    brand_tagline: 'One App. Every Connection.',
    maintenance_mode: 'false',
    allow_public_registration: 'true',
    stories_ttl_hours: '24',
    max_media_upload_mb: '30',
    enable_deep_reels: 'true',
    enable_webrtc_calls: 'true',
    enable_channels: 'true',
    enable_communities: 'true',
    support_email: 'deepgroupshq@gmail.com',
    support_url: '',
    terms_url: '/terms',
    privacy_url: '/privacy',
    platform_announcement: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [userSearch, setUserSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<number, string>>({});

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        overviewRes,
        analyticsRes,
        usersRes,
        reportsRes,
        inquiriesRes,
        contentRes,
        commentsRes,
        settingsRes,
        chCommRes,
        aiMonRes,
        verifRes,
        spamRes,
        auditRes,
        sessionsRes,
      ] = await Promise.all([
        apiFetch<{ stats: AdminStats }>('/api/admin/overview'),
        apiFetch<{ analytics: AdminAnalyticsData }>('/api/admin/analytics').catch(() => ({
          analytics: null,
        })),
        apiFetch<{ users: UserProfile[] }>('/api/admin/users'),
        apiFetch<{ reports: AdminReport[] }>('/api/admin/reports'),
        apiFetch<{ inquiries: ContactInquiry[] }>('/api/admin/inquiries'),
        apiFetch<{ posts: AdminPostItem[]; reels: AdminReelItem[] }>('/api/admin/content'),
        apiFetch<{ comments: AdminCommentItem[] }>('/api/admin/comments').catch(() => ({
          comments: [],
        })),
        apiFetch<{ settings: Record<string, string> }>('/api/admin/settings'),
        apiFetch<{ channels: AdminChannelRow[]; communities: AdminCommunityRow[] }>(
          '/api/admin/channels-communities',
        ),
        apiFetch<AdminAiMonitoringSummary>('/api/admin/ai/monitoring').catch(() => null),
        apiFetch<{ requests: VerificationRequestItem[] }>('/api/admin/verifications').catch(() => ({
          requests: [],
        })),
        apiFetch<{
          events: Array<{
            id: number;
            targetType?: string;
            riskLevel?: string;
            snippet?: string;
            actionTaken?: string;
            usedAi?: boolean;
            reasons?: string | string[];
            createdAt: string;
          }>;
        }>('/api/admin/spam-events').catch(() => ({ events: [] })),
        apiFetch<{ logs: AdminAuditLogItem[] }>('/api/admin/audit-logs').catch(() => ({
          logs: [],
        })),
        apiFetch<{ sessions: AdminSessionItem[] }>('/api/admin/sessions').catch(() => ({
          sessions: [],
        })),
      ]);

      setStats(overviewRes.stats);
      setAnalytics(analyticsRes.analytics);
      setUsersList(usersRes.users || []);
      setReportsList(reportsRes.reports || []);
      setInquiriesList(inquiriesRes.inquiries || []);
      setAdminPosts(contentRes.posts || []);
      setAdminReels(contentRes.reels || []);
      setAdminComments(commentsRes.comments || []);
      setPlatformSettings((prev) => ({ ...prev, ...(settingsRes.settings || {}) }));
      setAdminChannels(chCommRes.channels || []);
      setAdminCommunities(chCommRes.communities || []);
      if (aiMonRes) {
        setAiMonitor(aiMonRes);
        setAiBudgetInput(String(aiMonRes.dailyLimitUnits));
      }
      setVerifications(verifRes.requests || []);
      setSpamEvents(spamRes.events || []);
      setAuditLogs(auditRes.logs || []);
      setActiveSessions(sessionsRes.sessions || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Founder Control Center data.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleUpdateUser = async (
    targetId: number,
    patch: { role?: 'user' | 'admin'; status?: 'active' | 'suspended' },
  ) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUsersList((prev) => prev.map((u) => (u.id === targetId ? res.user : u)));
      setNotice(`Account "${res.user.displayName}" updated and logged to audit trail.`);
      const [overviewRes, auditRes] = await Promise.all([
        apiFetch<{ stats: AdminStats }>('/api/admin/overview'),
        apiFetch<{ logs: AdminAuditLogItem[] }>('/api/admin/audit-logs').catch(() => ({ logs: auditLogs })),
      ]);
      setStats(overviewRes.stats);
      setAuditLogs(auditRes.logs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user.');
    }
  };

  const handleModeratePost = async (postId: number, isRemoved: boolean) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/posts/${postId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isRemoved }),
      });
      setAdminPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, isRemoved } : p)),
      );
      setNotice(
        isRemoved
          ? `Post #${postId} removed from public feeds.`
          : `Post #${postId} restored.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to moderate post.');
    }
  };

  const handleModerateReel = async (reelId: number, isRemoved: boolean) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/reels/${reelId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isRemoved }),
      });
      setAdminReels((prev) =>
        prev.map((r) => (r.id === reelId ? { ...r, isRemoved } : r)),
      );
      setNotice(
        isRemoved
          ? `Reel #${reelId} removed from Deep Reels.`
          : `Reel #${reelId} restored.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to moderate reel.');
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/comments/${commentId}`, { method: 'DELETE' });
      setAdminComments((prev) => prev.filter((c) => c.id !== commentId));
      setNotice(`Comment #${commentId} removed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove comment.');
    }
  };

  const handleModerateChannel = async (
    channelId: number,
    patch: { isSuspended?: boolean; isVerified?: boolean },
  ) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ channel: AdminChannelRow }>(
        `/api/admin/channels/${channelId}`,
        { method: 'PATCH', body: JSON.stringify(patch) },
      );
      setAdminChannels((prev) =>
        prev.map((c) => (c.id === channelId ? { ...c, ...res.channel } : c)),
      );
      setNotice(`Channel #${channelId} updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update channel.');
    }
  };

  const handleModerateCommunity = async (communityId: number, isSuspended: boolean) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ community: AdminCommunityRow }>(
        `/api/admin/communities/${communityId}`,
        { method: 'PATCH', body: JSON.stringify({ isSuspended }) },
      );
      setAdminCommunities((prev) =>
        prev.map((c) => (c.id === communityId ? { ...c, ...res.community } : c)),
      );
      setNotice(
        isSuspended
          ? `Community #${communityId} suspended.`
          : `Community #${communityId} restored.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update community.');
    }
  };

  const handleUpdateReport = async (
    reportId: number,
    status: 'open' | 'reviewing' | 'resolved' | 'dismissed',
  ) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNotes: resolutionDrafts[reportId] ?? '',
        }),
      });
      setNotice(`Report #${reportId} updated to ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update report.');
    }
  };

  const handleUpdateInquiry = async (
    id: number,
    status: 'new' | 'responded' | 'closed',
  ) => {
    try {
      await apiFetch(`/api/admin/inquiries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setInquiriesList((prev) =>
        prev.map((inq) => (inq.id === id ? { ...inq, status } : inq)),
      );
      setNotice(`Inquiry #${id} marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update inquiry.');
    }
  };

  const handleRevokeSession = async (sessionId: number) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/sessions/${sessionId}`, { method: 'DELETE' });
      setActiveSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setNotice(`Session #${sessionId} revoked and recorded in audit logs.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke session.');
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingSettings(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: platformSettings }),
      });
      setNotice('System settings saved to Cloud SQL and recorded in audit logs.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save system settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateAiAdminSettings = async (patch: {
    dailyLimitUnits?: number;
    platformFlags?: Record<string, boolean>;
  }) => {
    setError(null);
    setNotice(null);
    try {
      const next = await apiFetch<AdminAiMonitoringSummary>('/api/admin/ai/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setNotice('AI quota and feature flags updated.');
      setAiMonitor(next);
      setAiBudgetInput(String(next.dailyLimitUnits));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update AI governance settings.',
      );
    }
  };

  const handleReviewVerification = async (
    requestId: number,
    decision: 'approved' | 'rejected',
  ) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/verifications/${requestId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: decision }),
      });
      setNotice(
        decision === 'approved'
          ? 'Deep ID verification approved and badge granted.'
          : 'Verification request rejected.',
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to review verification request.',
      );
    }
  };

  const formatUptime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins}m ${seconds % 60}s`;
  };

  if (currentUser.role !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center p-8 bg-[#F4F3EF] dark:bg-[#09090B]">
        <div className="max-w-md rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-[#111115] p-8 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
          <h2 className="font-display text-lg font-bold text-[#111115] dark:text-white">
            Founder / Super Admin Access Required
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            This control center is restricted exclusively to authorized Deep Connect administrators.
          </p>
        </div>
      </div>
    );
  }

  const filteredUsers = usersList.filter((u) => {
    if (userFilter === 'active' && u.status !== 'active') return false;
    if (userFilter === 'suspended' && u.status !== 'suspended') return false;
    if (userFilter === 'admins' && u.role !== 'admin') return false;
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q)
    );
  });

  const openReportsCount = reportsList.filter(
    (r) => r.status === 'open' || r.status === 'reviewing',
  ).length;
  const pendingVerificationsCount = verifications.filter((v) => v.status === 'pending').length;

  const navSections: Array<{
    id: FounderSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'Users', icon: Users, badge: usersList.length },
    {
      id: 'content',
      label: 'Content',
      icon: Flag,
      badge: openReportsCount > 0 ? openReportsCount : undefined,
    },
    {
      id: 'platform',
      label: 'Platform',
      icon: Layers,
      badge: pendingVerificationsCount > 0 ? pendingVerificationsCount : undefined,
    },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#09090B] p-5 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA] tracking-wide uppercase">
              Deep Technologies · Founder Control Center
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#07152F] dark:text-white">
              Super Admin Dashboard
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Real-time PostgreSQL governance across accounts, content moderation, communities, channels, analytics, security logs, and system configuration.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#07152F] dark:text-white bg-white dark:bg-[#111115] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Live Data
          </button>
        </div>

        {/* Strict E2EE Privacy Boundary Banner */}
        <div className="p-3.5 rounded-xl bg-blue-50/80 dark:bg-[#07152F]/60 border border-blue-200 dark:border-blue-900/60 text-xs text-slate-700 dark:text-blue-200 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-[#0866FF] shrink-0" />
          <span>
            <strong>Privacy Guarantee:</strong> Super Admins govern accounts, public posts, reels, comments, channels, communities, and abuse reports. Private end-to-end encrypted direct message plaintext is cryptographically inaccessible to administrators.
          </span>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-900 dark:text-emerald-200">
            {notice}
          </div>
        )}

        {/* 7-Section Founder Navigation Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#DFDDD5] dark:border-[#27272A]">
          {navSections.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#0866FF] to-[#6428E8] text-white shadow-xs'
                    : 'bg-white dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300 hover:text-[#07152F] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ================================================================= */}
        {/* 1. OVERVIEW SECTION                                               */}
        {/* ================================================================= */}
        {section === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: 'Total Users',
                  value: stats?.totalUsers ?? 0,
                  detail: `${analytics?.activeUsers24h ?? 0} active (24h) · ${stats?.suspendedUsers ?? 0} suspended`,
                },
                {
                  label: 'New Registrations',
                  value: analytics?.newUsers7d ?? 0,
                  detail: `${analytics?.newUsers24h ?? 0} in 24h · ${analytics?.newUsers30d ?? 0} in 30d`,
                },
                {
                  label: 'Messages & Calls',
                  value: stats?.totalMessages ?? 0,
                  detail: `${stats?.messagesLast24h ?? 0} msgs (24h) · ${analytics?.callsTotal ?? stats?.totalCalls ?? 0} calls`,
                },
                {
                  label: 'Open Safety Queue',
                  value: openReportsCount + pendingVerificationsCount,
                  detail: `${openReportsCount} open reports · ${pendingVerificationsCount} ID requests`,
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-1.5"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {kpi.label}
                  </p>
                  <p className="font-mono text-2xl font-bold text-[#07152F] dark:text-white tabular-nums">
                    {loading && !stats ? '—' : kpi.value}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {kpi.detail}
                  </p>
                </div>
              ))}
            </div>

            {/* Platform Content & Infrastructure Health */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#0866FF]" />
                  Platform Activity Summary
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Public Posts', value: stats?.totalPosts ?? 0 },
                    { label: 'Deep Reels', value: stats?.totalReels ?? 0 },
                    { label: 'Active Stories', value: stats?.totalStories ?? 0 },
                    { label: 'Communities', value: analytics?.communitiesTotal ?? adminCommunities.length },
                    { label: 'Broadcast Channels', value: analytics?.channelsTotal ?? adminChannels.length },
                    { label: 'Active Sessions', value: activeSessions.length },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A] flex items-center justify-between"
                    >
                      <span className="text-slate-600 dark:text-slate-400">{item.label}</span>
                      <span className="font-mono font-bold text-[#07152F] dark:text-white tabular-nums">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#6428E8]" />
                  Runtime & Database Health
                </h3>
                <div className="space-y-2.5 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A] flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">PostgreSQL Database</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 capitalize">
                      {analytics?.dbStatus || 'healthy'}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A] flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Process Uptime</span>
                    <span className="font-mono font-semibold text-[#07152F] dark:text-white tabular-nums">
                      {analytics ? formatUptime(analytics.uptimeSec) : '—'}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A] flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Memory Footprint (RSS)</span>
                    <span className="font-mono font-semibold text-[#07152F] dark:text-white tabular-nums">
                      {analytics ? `${analytics.memoryRssMb} MB` : '—'}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A] flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Media Uploads Storage</span>
                    <span className="font-mono font-semibold text-[#07152F] dark:text-white tabular-nums">
                      {analytics
                        ? `${formatFileSize(analytics.storageBytes)} (${analytics.storageFiles} files)`
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Audit Actions Preview */}
            <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white">
                  Recent Administrative Actions
                </h3>
                <button
                  type="button"
                  onClick={() => setSection('security')}
                  className="text-xs font-semibold text-[#0866FF] hover:underline cursor-pointer"
                >
                  View full audit log
                </button>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No administrative actions logged yet.</p>
              ) : (
                <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] text-xs">
                  {auditLogs.slice(0, 5).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#07152F] dark:text-white truncate">
                          {log.action}{' '}
                          <span className="font-normal text-slate-500">
                            · {log.targetType} #{log.targetId || '—'}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          By {log.admin?.displayName || 'System'} · {log.details || 'Action recorded'}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {formatRelativeTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 2. USERS SECTION                                                  */}
        {/* ================================================================= */}
        {section === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: `All (${usersList.length})` },
                    {
                      id: 'active',
                      label: `Active (${usersList.filter((u) => u.status === 'active').length})`,
                    },
                    {
                      id: 'suspended',
                      label: `Suspended (${usersList.filter((u) => u.status === 'suspended').length})`,
                    },
                    {
                      id: 'admins',
                      label: `Admins (${usersList.filter((u) => u.role === 'admin').length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap ${
                      userFilter === f.id
                        ? 'bg-[#0866FF] text-white'
                        : 'bg-white dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, @username, or email..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111115] text-[#07152F] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#09090B]/60">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Verified</th>
                    <th className="py-3 px-4">Last Seen</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] text-xs">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <UserAvatar name={u.displayName} avatarUrl={u.avatarUrl} size="sm" />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#07152F] dark:text-white flex items-center gap-1">
                                <span className="truncate">{u.displayName}</span>
                                {u.isVerifiedBadge && (
                                  <BadgeCheck className="w-3.5 h-3.5 text-[#0866FF] shrink-0" />
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                @{u.username} · {u.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold capitalize ${
                              u.role === 'admin'
                                ? 'bg-[#6428E8]/15 text-[#6428E8] dark:text-[#C4B5FD]'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold capitalize ${
                              u.status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {u.emailVerified ? 'Verified' : 'Pending'}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatRelativeTime(u.lastSeenAt)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isSelf ? (
                            <span className="text-[11px] text-slate-400">Current Founder</span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateUser(u.id, {
                                    role: u.role === 'admin' ? 'user' : 'admin',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                              >
                                <ShieldCheck className="w-3 h-3" />
                                {u.role === 'admin' ? 'Revoke Admin' : 'Make Admin'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateUser(u.id, {
                                    status: u.status === 'active' ? 'suspended' : 'active',
                                  })
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                                  u.status === 'active'
                                    ? 'border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                    : 'border border-emerald-200 dark:border-emerald-800 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                {u.status === 'active' ? (
                                  <>
                                    <UserX className="w-3 h-3" /> Suspend
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-3 h-3" /> Restore
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No users match your search filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 3. CONTENT MODERATION SECTION (Reports, Posts, Reels, Comments)   */}
        {/* ================================================================= */}
        {section === 'content' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'reports', label: `Reported Queue (${reportsList.length})` },
                  { id: 'posts', label: `Posts (${adminPosts.length})` },
                  { id: 'reels', label: `Reels (${adminReels.length})` },
                  { id: 'comments', label: `Comments (${adminComments.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setContentView(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    contentView === tab.id
                      ? 'bg-[#0866FF] text-white'
                      : 'bg-white dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {contentView === 'reports' && (
              <div className="space-y-4">
                {reportsList.length === 0 ? (
                  <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center text-sm text-slate-500">
                    No safety reports submitted.
                  </div>
                ) : (
                  reportsList.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            Report #{r.id} · {formatRelativeTime(r.createdAt)} ·{' '}
                            <span className="font-sans font-semibold capitalize text-[#07152F] dark:text-white">
                              Status: {r.status}
                            </span>
                            {r.communityId ? ` · Community #${r.communityId}` : ''}
                            {r.channelId ? ` · Channel #${r.channelId}` : ''}
                            {r.postId ? ` · Post #${r.postId}` : ''}
                            {r.reelId ? ` · Reel #${r.reelId}` : ''}
                            {r.commentId ? ` · Comment #${r.commentId}` : ''}
                          </p>
                          <h4 className="font-display text-sm font-bold text-[#07152F] dark:text-white">
                            {r.reason}
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            Reported by <strong>{r.reporter?.displayName || 'Unknown'}</strong>
                            {r.reportedUser ? (
                              <>
                                {' '}
                                against{' '}
                                <strong>
                                  {r.reportedUser.displayName} (@{r.reportedUser.username})
                                </strong>
                              </>
                            ) : null}
                          </p>
                        </div>

                        {r.reportedUser && r.reportedUser.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateUser(r.reportedUser!.id, { status: 'suspended' })
                            }
                            className="px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                          >
                            Suspend Reported User
                          </button>
                        )}
                      </div>

                      {r.details && (
                        <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] rounded-lg p-3.5">
                          {r.details}
                        </p>
                      )}

                      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                        <input
                          type="text"
                          value={resolutionDrafts[r.id] ?? r.resolutionNotes ?? ''}
                          onChange={(e) =>
                            setResolutionDrafts((prev) => ({
                              ...prev,
                              [r.id]: e.target.value,
                            }))
                          }
                          placeholder="Add internal moderation note..."
                          className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleUpdateReport(r.id, 'reviewing')}
                            className="px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            Reviewing
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateReport(r.id, 'resolved')}
                            className="px-3 py-2 text-xs font-semibold text-white bg-[#0866FF] hover:bg-blue-700 rounded-lg cursor-pointer"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateReport(r.id, 'dismissed')}
                            className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {contentView === 'posts' && (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#0866FF]" />
                  Public Feed Posts ({adminPosts.length})
                </h3>
                {adminPosts.length === 0 ? (
                  <p className="text-xs text-slate-500">No posts published yet.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    {adminPosts.map((p) => (
                      <div key={p.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-semibold text-[#07152F] dark:text-white">
                            {p.author.displayName}{' '}
                            <span className="font-normal text-slate-500">
                              @{p.author.username} · {formatRelativeTime(p.createdAt)}
                            </span>
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {p.caption || `[${p.mediaType} attachment]`}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            Post #{p.id} · {p.category} ·{' '}
                            <span className={p.isRemoved ? 'text-rose-500' : 'text-emerald-600'}>
                              {p.isRemoved ? 'Removed' : 'Visible'}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleModeratePost(p.id, !p.isRemoved)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg shrink-0 cursor-pointer ${
                            p.isRemoved
                              ? 'border border-emerald-200 dark:border-emerald-800 text-emerald-600'
                              : 'border border-rose-200 dark:border-rose-800 text-rose-600'
                          }`}
                        >
                          {p.isRemoved ? (
                            <>
                              <RotateCcw className="w-3 h-3" /> Restore
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3" /> Remove
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {contentView === 'reels' && (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <Film className="w-4 h-4 text-[#6428E8]" />
                  Deep Reels ({adminReels.length})
                </h3>
                {adminReels.length === 0 ? (
                  <p className="text-xs text-slate-500">No reels published yet.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    {adminReels.map((r) => (
                      <div key={r.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-semibold text-[#07152F] dark:text-white">
                            {r.author.displayName}{' '}
                            <span className="font-normal text-slate-500">
                              @{r.author.username} · {r.viewsCount} views
                            </span>
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {r.caption || 'Video Reel'}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            Reel #{r.id} · {r.category} ·{' '}
                            <span className={r.isRemoved ? 'text-rose-500' : 'text-emerald-600'}>
                              {r.isRemoved ? 'Removed' : 'Visible'}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleModerateReel(r.id, !r.isRemoved)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg shrink-0 cursor-pointer ${
                            r.isRemoved
                              ? 'border border-emerald-200 dark:border-emerald-800 text-emerald-600'
                              : 'border border-rose-200 dark:border-rose-800 text-rose-600'
                          }`}
                        >
                          {r.isRemoved ? (
                            <>
                              <RotateCcw className="w-3 h-3" /> Restore
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3" /> Remove
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {contentView === 'comments' && (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#0866FF]" />
                  Recent Public Comments ({adminComments.length})
                </h3>
                {adminComments.length === 0 ? (
                  <p className="text-xs text-slate-500">No comments recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    {adminComments.map((c) => (
                      <div key={c.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-semibold text-[#07152F] dark:text-white">
                            {c.author?.displayName || 'User'}{' '}
                            <span className="font-normal text-slate-500">
                              @{c.author?.username || 'member'} · {formatRelativeTime(c.createdAt)}
                            </span>
                          </p>
                          <p className="text-xs text-slate-700 dark:text-slate-300">{c.body}</p>
                          <p className="text-[11px] font-mono text-slate-400">
                            Comment #{c.id} ·{' '}
                            {c.postId ? `Post #${c.postId}` : c.reelId ? `Reel #${c.reelId}` : 'Feed'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteComment(c.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* 4. PLATFORM SECTION (Communities, Channels, Verifications, Help)  */}
        {/* ================================================================= */}
        {section === 'platform' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Channels */}
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <Radio className="w-4 h-4 text-[#6428E8]" />
                  Broadcast Channels ({adminChannels.length})
                </h3>
                {adminChannels.length === 0 ? (
                  <p className="text-xs text-slate-500">No channels created yet.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] max-h-[420px] overflow-y-auto">
                    {adminChannels.map((ch) => (
                      <div key={ch.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#07152F] dark:text-white flex items-center gap-1 truncate">
                            <span className="truncate">{ch.name}</span>
                            {ch.isVerified && (
                              <BadgeCheck className="w-3.5 h-3.5 text-[#0866FF] shrink-0" />
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            @{ch.handle} · {ch.category} ·{' '}
                            <span
                              className={
                                ch.isSuspended ? 'text-rose-500 font-semibold' : 'text-emerald-600'
                              }
                            >
                              {ch.isSuspended ? 'Suspended' : 'Active'}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateChannel(ch.id, { isVerified: !ch.isVerified })
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-blue-200 dark:border-blue-800 text-[#0866FF] dark:text-[#60A5FA] cursor-pointer"
                          >
                            {ch.isVerified ? 'Unverify' : 'Verify'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateChannel(ch.id, { isSuspended: !ch.isSuspended })
                            }
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                              ch.isSuspended
                                ? 'border border-emerald-200 text-emerald-600'
                                : 'border border-rose-200 text-rose-600'
                            }`}
                          >
                            {ch.isSuspended ? 'Restore' : 'Suspend'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Communities */}
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#0866FF]" />
                  Communities ({adminCommunities.length})
                </h3>
                {adminCommunities.length === 0 ? (
                  <p className="text-xs text-slate-500">No communities created yet.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] max-h-[420px] overflow-y-auto">
                    {adminCommunities.map((cm) => (
                      <div key={cm.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#07152F] dark:text-white truncate">
                            {cm.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {cm.category} · Code <span className="font-mono">{cm.inviteCode}</span> ·{' '}
                            <span
                              className={
                                cm.isSuspended ? 'text-rose-500 font-semibold' : 'text-emerald-600'
                              }
                            >
                              {cm.isSuspended ? 'Suspended' : 'Active'}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleModerateCommunity(cm.id, !cm.isSuspended)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md shrink-0 cursor-pointer ${
                            cm.isSuspended
                              ? 'border border-emerald-200 text-emerald-600'
                              : 'border border-rose-200 text-rose-600'
                          }`}
                        >
                          {cm.isSuspended ? 'Restore' : 'Suspend'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Deep ID Verification Applications & Support Inquiries */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4 text-[#0866FF]" />
                  Deep ID Verification Queue ({verifications.length})
                </h3>
                {verifications.length === 0 ? (
                  <p className="text-xs text-slate-500">No verification requests submitted.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] max-h-[420px] overflow-y-auto">
                    {verifications.map((v) => (
                      <div key={v.id} className="py-3 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#07152F] dark:text-white">
                              {v.fullName}{' '}
                              <span className="font-normal text-slate-500">
                                ({v.category}) · {v.status}
                              </span>
                            </p>
                            {v.user && (
                              <p className="text-[11px] text-slate-500">
                                @{v.user.username} · {v.user.displayName}
                              </p>
                            )}
                            {v.statement && (
                              <p className="text-slate-600 dark:text-slate-300 mt-1">
                                {v.statement}
                              </p>
                            )}
                          </div>
                          {v.status === 'pending' && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleReviewVerification(v.id, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white font-semibold cursor-pointer"
                              >
                                <Check className="w-3 h-3" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewVerification(v.id, 'rejected')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800 text-rose-600 font-semibold cursor-pointer"
                              >
                                <X className="w-3 h-3" /> Reject
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#6428E8]" />
                  Support & Contact Inquiries ({inquiriesList.length})
                </h3>
                {inquiriesList.length === 0 ? (
                  <p className="text-xs text-slate-500">No support inquiries received yet.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] max-h-[420px] overflow-y-auto">
                    {inquiriesList.map((inq) => (
                      <div key={inq.id} className="py-3 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#07152F] dark:text-white">
                              {inq.subject}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {inq.name} ({inq.email}) · {formatRelativeTime(inq.createdAt)}
                            </p>
                          </div>
                          <select
                            value={inq.status}
                            onChange={(e) =>
                              void handleUpdateInquiry(
                                inq.id,
                                e.target.value as 'new' | 'responded' | 'closed',
                              )
                            }
                            className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                          >
                            <option value="new">New</option>
                            <option value="responded">Responded</option>
                            <option value="closed">Closed</option>
                          </select>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 line-clamp-3">
                          {inq.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 5. ANALYTICS SECTION (Growth, Engagement, Storage, AI Telemetry)  */}
        {/* ================================================================= */}
        {section === 'analytics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: 'New Users (24h / 7d / 30d)',
                  value: `${analytics?.newUsers24h ?? 0} / ${analytics?.newUsers7d ?? 0} / ${analytics?.newUsers30d ?? 0}`,
                },
                {
                  label: 'Active Users (24h)',
                  value: String(analytics?.activeUsers24h ?? 0),
                },
                {
                  label: '7-Day Messages & Posts',
                  value: `${analytics?.messages7d ?? 0} msgs · ${analytics?.posts7d ?? 0} posts`,
                },
                {
                  label: 'Total Likes & Comments',
                  value: `${analytics?.likesTotal ?? 0} / ${analytics?.commentsTotal ?? 0}`,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-1"
                >
                  <p className="text-xs text-slate-500">{card.label}</p>
                  <p className="font-mono text-lg font-bold text-[#07152F] dark:text-white tabular-nums">
                    {card.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[#0866FF]" />
                  Storage & Call Volume
                </h3>
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between py-2 border-b border-[#DFDDD5]/70 dark:border-[#27272A]">
                    <span className="text-slate-600 dark:text-slate-400">Stored Media Files</span>
                    <span className="font-mono font-bold text-[#07152F] dark:text-white tabular-nums">
                      {analytics?.storageFiles ?? 0} files ({formatFileSize(analytics?.storageBytes ?? 0)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-[#DFDDD5]/70 dark:border-[#27272A]">
                    <span className="text-slate-600 dark:text-slate-400">WebRTC Calls (7d / All-Time)</span>
                    <span className="font-mono font-bold text-[#07152F] dark:text-white tabular-nums">
                      {analytics?.calls7d ?? 0} / {analytics?.callsTotal ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-[#DFDDD5]/70 dark:border-[#27272A]">
                    <span className="text-slate-600 dark:text-slate-400">Communities / Channels</span>
                    <span className="font-mono font-bold text-[#07152F] dark:text-white tabular-nums">
                      {analytics?.communitiesTotal ?? 0} / {analytics?.channelsTotal ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-600 dark:text-slate-400">Server Memory & Uptime</span>
                    <span className="font-mono font-bold text-[#07152F] dark:text-white tabular-nums">
                      {analytics?.memoryRssMb ?? 0} MB · {analytics ? formatUptime(analytics.uptimeSec) : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* AI Quota & Feature Controls */}
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-[#6428E8]" />
                    Deep AI Usage & Daily Cap
                  </h3>
                  {aiMonitor && (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={10}
                        max={5000}
                        value={aiBudgetInput}
                        onChange={(e) => setAiBudgetInput(e.target.value)}
                        className="w-20 px-2 py-1 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateAiAdminSettings({
                            dailyLimitUnits: Number(aiBudgetInput) || 120,
                          })
                        }
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-[#0866FF] rounded-md cursor-pointer"
                      >
                        Set Cap
                      </button>
                    </div>
                  )}
                </div>

                {aiMonitor ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A]">
                        <p className="text-slate-500">AI Requests (24h)</p>
                        <p className="font-mono text-lg font-bold text-[#07152F] dark:text-white tabular-nums">
                          {aiMonitor.totalRequests24h}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A]">
                        <p className="text-slate-500">Est. AI Cost (All-Time)</p>
                        <p className="font-mono text-lg font-bold text-[#07152F] dark:text-white tabular-nums">
                          ${aiMonitor.estimatedCostAllTimeUsd.toFixed(4)}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {Object.entries(aiMonitor.platformFlags || {}).map(([key, enabled]) => (
                        <div
                          key={key}
                          className="p-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between gap-2"
                        >
                          <span className="font-mono text-[11px] truncate">{key}</span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateAiAdminSettings({
                                platformFlags: { ...aiMonitor.platformFlags, [key]: !enabled },
                              })
                            }
                            className={`px-2 py-0.5 rounded font-semibold text-[10px] cursor-pointer ${
                              enabled
                                ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {enabled ? 'On' : 'Off'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">AI usage telemetry unavailable.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 6. SECURITY SECTION (Audit Logs, Active Sessions, Spam Alerts)    */}
        {/* ================================================================= */}
        {section === 'security' && (
          <div className="space-y-6">
            {/* Admin Audit Logs */}
            <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0866FF]" />
                Administrative Audit Logs ({auditLogs.length})
              </h3>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No administrative actions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
                  <table className="w-full text-left text-xs min-w-[680px]">
                    <thead>
                      <tr className="border-b border-[#DFDDD5] dark:border-[#27272A] text-slate-500">
                        <th className="py-2 pr-3">Action</th>
                        <th className="py-2 px-3">Admin</th>
                        <th className="py-2 px-3">Target</th>
                        <th className="py-2 px-3">Details</th>
                        <th className="py-2 pl-3 text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-[#0866FF] dark:text-[#60A5FA]">
                            {log.action}
                          </td>
                          <td className="py-2.5 px-3 text-[#07152F] dark:text-white">
                            {log.admin?.displayName || 'System'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                            {log.targetType} #{log.targetId || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                            {log.details || '—'}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-mono text-[11px] text-slate-400 whitespace-nowrap">
                            {formatRelativeTime(log.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Active Sessions with Revoke */}
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-[#6428E8]" />
                  Active User Sessions ({activeSessions.length})
                </h3>
                {activeSessions.length === 0 ? (
                  <p className="text-xs text-slate-500">No active sessions found.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] max-h-[380px] overflow-y-auto text-xs">
                    {activeSessions.map((s) => (
                      <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#07152F] dark:text-white truncate">
                            {s.user?.displayName || `User #${s.userId}`}{' '}
                            <span className="font-normal text-slate-500">
                              @{s.user?.username || 'member'}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {s.deviceLabel || `${s.browserName} · ${s.osName}`} · IP {s.ipHint || '—'} ·{' '}
                            {formatRelativeTime(s.lastActiveAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRevokeSession(s.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-rose-600 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md cursor-pointer shrink-0"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Spam & Abuse Alerts */}
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#07152F] dark:text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-500" />
                  Spam & Abuse Alerts ({spamEvents.length})
                </h3>
                {spamEvents.length === 0 ? (
                  <p className="text-xs text-slate-500">No spam alerts logged.</p>
                ) : (
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] max-h-[380px] overflow-y-auto text-xs">
                    {spamEvents.map((ev) => {
                      const reasonText = Array.isArray(ev.reasons)
                        ? ev.reasons.join(' · ')
                        : ev.reasons || '';
                      return (
                        <div key={ev.id} className="py-3 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold uppercase text-rose-600 dark:text-rose-400">
                              {ev.riskLevel || 'low'} risk · {ev.actionTaken || 'logged'}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {formatRelativeTime(ev.createdAt)}
                            </span>
                          </div>
                          {ev.snippet && (
                            <p className="text-[11px] text-slate-500 italic truncate">
                              “{ev.snippet}”
                            </p>
                          )}
                          {reasonText && (
                            <p className="text-slate-600 dark:text-slate-300">{reasonText}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 7. SYSTEM SETTINGS SECTION                                        */}
        {/* ================================================================= */}
        {section === 'settings' && (
          <form
            onSubmit={handleSavePlatformSettings}
            className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-6 max-w-4xl"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-[#0866FF]" />
              <h3 className="font-display text-base font-bold text-[#07152F] dark:text-white">
                System Configuration & Branding
              </h3>
            </div>

            {/* Branding */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Platform Brand Name
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={platformSettings.brand_name ?? 'Deep Connect'}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, brand_name: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Brand Tagline
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={platformSettings.brand_tagline ?? 'One App. Every Connection.'}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, brand_tagline: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>
            </div>

            {/* Maintenance & Feature Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  key: 'maintenance_mode',
                  label: 'Maintenance Mode',
                  trueLabel: 'Active — Maintenance Banner',
                  falseLabel: 'Normal Operation',
                },
                {
                  key: 'allow_public_registration',
                  label: 'Public Registration',
                  trueLabel: 'Enabled — Open Signups',
                  falseLabel: 'Invite / Admin Only',
                },
                {
                  key: 'enable_deep_reels',
                  label: 'Deep Reels Module',
                  trueLabel: 'Enabled',
                  falseLabel: 'Disabled',
                },
                {
                  key: 'enable_webrtc_calls',
                  label: 'WebRTC Voice & Video Calls',
                  trueLabel: 'Enabled',
                  falseLabel: 'Disabled',
                },
                {
                  key: 'enable_channels',
                  label: 'Broadcast Channels',
                  trueLabel: 'Enabled',
                  falseLabel: 'Disabled',
                },
                {
                  key: 'enable_communities',
                  label: 'Communities Hub',
                  trueLabel: 'Enabled',
                  falseLabel: 'Disabled',
                },
              ].map((toggle) => (
                <div key={toggle.key} className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {toggle.label}
                  </label>
                  <select
                    value={platformSettings[toggle.key] ?? 'true'}
                    onChange={(e) =>
                      setPlatformSettings((p) => ({ ...p, [toggle.key]: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                  >
                    <option value="true">{toggle.trueLabel}</option>
                    <option value="false">{toggle.falseLabel}</option>
                  </select>
                </div>
              ))}
            </div>

            {/* Limits & Legal / Support URLs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Story Expiration (Hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={platformSettings.stories_ttl_hours ?? '24'}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, stories_ttl_hours: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Max Media Upload Size (MB)
                </label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={platformSettings.max_media_upload_mb ?? '30'}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, max_media_upload_mb: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Support Email
                </label>
                <input
                  type="email"
                  value={platformSettings.support_email ?? ''}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, support_email: e.target.value }))
                  }
                  placeholder="deepgroupshq@gmail.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Support Help Center URL
                </label>
                <input
                  type="text"
                  value={platformSettings.support_url ?? ''}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, support_url: e.target.value }))
                  }
                  placeholder="/support"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Terms of Service Link
                </label>
                <input
                  type="text"
                  value={platformSettings.terms_url ?? '/terms'}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, terms_url: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Privacy Policy Link
                </label>
                <input
                  type="text"
                  value={platformSettings.privacy_url ?? '/privacy'}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, privacy_url: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Global Platform Announcement (optional)
              </label>
              <input
                type="text"
                maxLength={280}
                value={platformSettings.platform_announcement ?? ''}
                onChange={(e) =>
                  setPlatformSettings((p) => ({
                    ...p,
                    platform_announcement: e.target.value,
                  }))
                }
                placeholder="e.g. Scheduled maintenance window or product release note..."
                className="w-full px-3.5 py-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#07152F] dark:text-white"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSettings ? 'Saving Configuration...' : 'Save System Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
