import React, { useEffect, useState } from 'react';
import {
  AtSign,
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  CheckCheck,
  Heart,
  MessageCircle,
  MessageSquare,
  Phone,
  PhoneMissed,
  Radio,
  Shield,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type {
  ChannelSummary,
  ConversationSummary,
  NotificationItem,
  UserProfile,
} from '../../types/deepconnect.ts';

interface NotificationsViewProps {
  currentUser: UserProfile;
  notifications: NotificationItem[];
  mutedConversations?: ConversationSummary[];
  onUnmuteConversation?: (conversationId: number) => Promise<void>;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenConversation: (conversationId: number) => void;
  onUserUpdated: (user: UserProfile) => void;
}

type NotificationFilter = 'all' | 'unread' | 'social' | 'messages' | 'events';

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  notifications,
  mutedConversations = [],
  onUnmuteConversation,
  onMarkRead,
  onMarkAllRead,
  onOpenConversation,
  onUserUpdated,
}) => {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [savingPref, setSavingPref] = useState<string | null>(null);
  const [pushSupported] = useState(
    () => typeof window !== 'undefined' && 'Notification' in window,
  );
  const [pushPermission, setPushPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'denied',
  );
  const [pushOptIn, setPushOptIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dc_browser_push') === '1';
    } catch {
      return false;
    }
  });
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [mutedChannels, setMutedChannels] = useState<ChannelSummary[]>([]);
  const [unmutingKey, setUnmutingKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void apiFetch<{ channels: ChannelSummary[] }>('/api/channels')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.channels) ? res.channels : [];
        setMutedChannels(list.filter((c) => c.isFollowing && c.isMuted));
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleBrowserPush = async () => {
    setPushMessage(null);
    if (!pushSupported) {
      setPushMessage('This browser does not support desktop push notifications.');
      return;
    }
    if (pushOptIn && pushPermission === 'granted') {
      try {
        localStorage.setItem('dc_browser_push', '0');
      } catch {
        // ignore
      }
      setPushOptIn(false);
      setPushMessage('Browser push notifications paused for this device.');
      return;
    }

    if (Notification.permission === 'granted') {
      try {
        localStorage.setItem('dc_browser_push', '1');
      } catch {
        // ignore
      }
      setPushPermission('granted');
      setPushOptIn(true);
      setPushMessage('Browser push alerts enabled for background messages, calls, and updates.');
      return;
    }

    if (Notification.permission === 'denied') {
      setPushPermission('denied');
      setPushMessage(
        'Browser notifications are blocked in site settings. Enable them in your browser address bar to turn alerts back on.',
      );
      return;
    }

    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
      if (result === 'granted') {
        try {
          localStorage.setItem('dc_browser_push', '1');
        } catch {
          // ignore
        }
        setPushOptIn(true);
        setPushMessage('Browser push alerts enabled!');
      } else {
        setPushOptIn(false);
        setPushMessage('Notification permission was not granted.');
      }
    } catch {
      setPushMessage('Unable to request notification permission in this context.');
    }
  };

  const handleUnmuteChannel = async (channelId: number) => {
    setUnmutingKey(`ch-${channelId}`);
    try {
      await apiFetch(`/api/channels/${channelId}/mute`, {
        method: 'PATCH',
        body: JSON.stringify({ isMuted: false }),
      });
      setMutedChannels((prev) => prev.filter((c) => c.id !== channelId));
    } finally {
      setUnmutingKey(null);
    }
  };

  const handleUnmuteConv = async (convId: number) => {
    if (!onUnmuteConversation) return;
    setUnmutingKey(`conv-${convId}`);
    try {
      await onUnmuteConversation(convId);
    } finally {
      setUnmutingKey(null);
    }
  };

  const safeNotifications = Array.isArray(notifications) ? notifications : [];

  const visible = safeNotifications.filter((n) => {
    if (filter === 'unread') return !n.isRead;
    if (filter === 'social') {
      return ['like', 'comment', 'follow', 'mention', 'story_reaction'].includes(n.type);
    }
    if (filter === 'messages') {
      return [
        'message',
        'group_invite',
        'group_update',
        'call',
        'missed_call',
        'channel_update',
      ].includes(n.type);
    }
    if (filter === 'events') {
      return ['reminder', 'event', 'system', 'security'].includes(n.type);
    }
    return true;
  });

  const togglePref = async (
    key: 'notifyMessages' | 'notifyGroups' | 'notifyMentions',
    nextValue: boolean,
  ) => {
    setSavingPref(key);
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: nextValue }),
      });
      onUserUpdated(data.user);
    } finally {
      setSavingPref(null);
    }
  };

  const renderIcon = (type: string) => {
    switch (type) {
      case 'like':
        return <Heart className="w-4 h-4 text-rose-500" />;
      case 'comment':
        return <MessageCircle className="w-4 h-4 text-[#0866FF] dark:text-[#60A5FA]" />;
      case 'follow':
        return <UserPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'mention':
        return <AtSign className="w-4 h-4 text-[#6428E8] dark:text-[#A78BFA]" />;
      case 'story_reaction':
        return <Sparkles className="w-4 h-4 text-amber-500" />;
      case 'call':
        return <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'missed_call':
        return <PhoneMissed className="w-4 h-4 text-rose-500" />;
      case 'channel_update':
        return <Radio className="w-4 h-4 text-[#6428E8] dark:text-[#A78BFA]" />;
      case 'group_invite':
      case 'group_update':
        return <Users className="w-4 h-4 text-[#0866FF] dark:text-[#60A5FA]" />;
      case 'reminder':
      case 'event':
        return <CalendarClock className="w-4 h-4 text-[#6428E8] dark:text-[#C4B5FD]" />;
      case 'security':
        return <Shield className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      default:
        return <MessageSquare className="w-4 h-4 text-[#0866FF] dark:text-[#60A5FA]" />;
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#09090B] p-5 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#111318] dark:text-white">
              Notifications
            </h2>
            <p className="text-sm text-[#525763] dark:text-[#A1A1AA]">
              Messages, missed calls, channel updates, likes, comments, followers, group invites, and login alerts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#111318] dark:text-white bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5 text-[#0866FF] dark:text-[#818CF8]" />
            Mark all read
          </button>
        </div>

        {/* Category Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'unread', label: 'Unread' },
              { id: 'social', label: 'Likes & Social' },
              { id: 'messages', label: 'Messages, Calls & Channels' },
              { id: 'events', label: 'Events & Security' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-gradient-to-r from-[#0866FF] to-[#6428E8] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Notifications Feed */}
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A] overflow-hidden">
          {visible.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Bell className="w-7 h-7 text-[#71717A] mx-auto opacity-60" />
              <p className="font-display text-sm font-bold text-[#111318] dark:text-white">
                {filter === 'unread' ? 'You are all caught up' : 'No notifications in this category'}
              </p>
              <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                Real-time alerts for messages, missed calls, likes, comments, followers, channels, and security events appear here.
              </p>
            </div>
          ) : (
            visible.map((item) => (
              <div
                key={item.id}
                className={`p-4 sm:p-5 flex items-start justify-between gap-4 transition-colors ${
                  item.isRead
                    ? 'bg-[#FFFFFF] dark:bg-[#111115]'
                    : 'bg-blue-50/50 dark:bg-[#0866FF]/10'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] border border-[#DFDDD5]/60 dark:border-[#27272A] flex items-center justify-center shrink-0 mt-0.5">
                    {renderIcon(item.type)}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#525763] dark:text-[#A1A1AA]">
                      <span className="font-semibold text-[#111318] dark:text-white text-sm">
                        {item.title}
                      </span>
                      {!item.isRead && (
                        <span className="text-[11px] font-semibold text-[#0866FF] dark:text-[#A78BFA]">
                          · Unread
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#525763] dark:text-[#D4D4D8]">{item.body}</p>
                    <p className="text-[11px] font-mono text-[#71717A] tabular-nums">
                      {formatRelativeTime(item.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.conversationId && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!item.isRead) void onMarkRead(item.id);
                        onOpenConversation(item.conversationId!);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-[#0866FF] dark:text-[#818CF8] hover:bg-blue-50 dark:hover:bg-[#18181D] rounded-lg cursor-pointer"
                    >
                      Open chat
                    </button>
                  )}
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => void onMarkRead(item.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#525763] dark:text-[#D4D4D8] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] rounded-lg cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Opt-In Browser Push Notifications */}
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-6 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0866FF]/10 text-[#0866FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
                  Browser Push Notifications
                </h3>
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                  Opt in to native browser alerts when Deep Connect is running in a background tab. Permission is only requested when you click below.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!pushSupported}
              onClick={() => void handleToggleBrowserPush()}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                pushOptIn && pushPermission === 'granted'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 text-white'
              }`}
            >
              {!pushSupported
                ? 'Unsupported Browser'
                : pushOptIn && pushPermission === 'granted'
                  ? 'Push Enabled (Pause)'
                  : pushPermission === 'denied'
                    ? 'Blocked in Browser'
                    : 'Enable Push Alerts'}
            </button>
          </div>
          {pushMessage && (
            <p className="text-xs text-[#0866FF] dark:text-[#93C5FD] bg-blue-50/70 dark:bg-[#0866FF]/10 border border-blue-200/70 dark:border-blue-800/40 rounded-lg px-3 py-2">
              {pushMessage}
            </p>
          )}
        </div>

        {/* Notification Settings */}
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-6 space-y-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
              Notification Preferences
            </h3>
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
              Choose which real-time activity alerts are recorded for your account.
            </p>
          </div>

          <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
            {[
              {
                key: 'notifyMessages' as const,
                title: 'Direct message & call alerts',
                desc: 'Receive notifications for private messages, voice notes, missed calls, and incoming calls.',
                value: currentUser.notifyMessages,
              },
              {
                key: 'notifyGroups' as const,
                title: 'Group, community, channel & event alerts',
                desc: 'Receive alerts for group invitations, broadcast channels, scheduled events, and community announcements.',
                value: currentUser.notifyGroups,
              },
              {
                key: 'notifyMentions' as const,
                title: 'Social likes, comments, follows & mentions',
                desc: 'Receive notifications for interactions on your posts, stories, and reels.',
                value: currentUser.notifyMentions,
              },
            ].map((pref) => (
              <div
                key={pref.key}
                className="py-4 flex items-center justify-between gap-4"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[#111318] dark:text-white">
                    {pref.title}
                  </p>
                  <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">{pref.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={pref.value}
                  disabled={savingPref === pref.key}
                  onClick={() => void togglePref(pref.key, !pref.value)}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                    pref.value
                      ? 'bg-gradient-to-r from-[#0866FF] to-[#6428E8]'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform mt-0.5 ${
                      pref.value ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Muted Conversations & Channels */}
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <BellOff className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA]" />
            <div>
              <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
                Muted Chats & Channels
              </h3>
              <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                Manage conversations and broadcast channels that are currently silenced.
              </p>
            </div>
          </div>

          {mutedConversations.length === 0 && mutedChannels.length === 0 ? (
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA] py-2">
              No conversations or channels are muted right now. You can mute individual threads from Chats or Channels.
            </p>
          ) : (
            <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
              {mutedConversations.map((conv) => (
                <div
                  key={`conv-${conv.id}`}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111318] dark:text-white truncate">
                      {conv.name ||
                        conv.members.find((m) => m.id !== currentUser.id)?.displayName ||
                        'Conversation'}
                    </p>
                    <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                      {conv.type === 'group' ? 'Group Chat' : 'Direct Message'} · Muted
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={unmutingKey === `conv-${conv.id}`}
                    onClick={() => void handleUnmuteConv(conv.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA] border border-[#0866FF]/30 hover:bg-blue-50 dark:hover:bg-[#0866FF]/10 rounded-lg cursor-pointer shrink-0"
                  >
                    {unmutingKey === `conv-${conv.id}` ? 'Updating...' : 'Unmute'}
                  </button>
                </div>
              ))}
              {mutedChannels.map((ch) => (
                <div
                  key={`ch-${ch.id}`}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111318] dark:text-white truncate">
                      {ch.name}
                    </p>
                    <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                      Channel @{ch.handle} · Muted
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={unmutingKey === `ch-${ch.id}`}
                    onClick={() => void handleUnmuteChannel(ch.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#6428E8] dark:text-[#A78BFA] border border-[#6428E8]/30 hover:bg-purple-50 dark:hover:bg-[#6428E8]/10 rounded-lg cursor-pointer shrink-0"
                  >
                    {unmutingKey === `ch-${ch.id}` ? 'Updating...' : 'Unmute'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

