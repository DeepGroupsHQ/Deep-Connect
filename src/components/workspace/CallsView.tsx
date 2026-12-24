import React, { useCallback, useEffect, useState } from 'react';
import {
  Loader2,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Users,
  Video,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type {
  CallRecord,
  ConversationSummary,
  DirectoryUser,
  UserProfile,
} from '../../types/deepconnect.ts';
import { Avatar } from '../Avatar.tsx';

interface CallsViewProps {
  user: UserProfile;
  conversations: ConversationSummary[];
  onStartCall: (params: {
    targetUser: { id: number; displayName: string; username: string; avatarUrl?: string };
    callType: 'voice' | 'video' | 'group';
    conversationId?: number | null;
  }) => void;
}

export const CallsView: React.FC<CallsViewProps> = ({
  user,
  conversations,
  onStartCall,
}) => {
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [contacts, setContacts] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [callRes, userRes] = await Promise.all([
        apiFetch<{ calls: CallRecord[] }>('/api/calls'),
        apiFetch<{ users: DirectoryUser[] }>('/api/users'),
      ]);
      setCalls(callRes.calls);
      setContacts(userRes.users.filter((u) => !u.isBlocked));
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const groupChannels = conversations.filter((c) => c.type === 'group' || c.type === 'community');

  const formatDuration = (sec: number) => {
    if (!sec) return '0s';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#111115] dark:text-white">
            Voice & Video Calls
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Peer-to-peer WebRTC voice calls, video calls, and group calling rooms
          </p>
        </div>
      </div>

      {/* Quick Start 1-to-1 or Group Call */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                Call History
              </h2>
              <button
                type="button"
                onClick={() => void loadData()}
                className="text-xs font-semibold text-[#4338CA] dark:text-blue-400 hover:underline cursor-pointer"
              >
                Refresh
              </button>
            </div>

            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#4338CA]" /> Loading call history...
              </div>
            ) : calls.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#111115] dark:text-white">
                  No call history yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Start a voice or video call from any contact on the right or inside any conversation.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                {calls.map((c) => {
                  const isOutgoing = c.callerId === user.id;
                  const peer = isOutgoing ? c.callee : c.caller;
                  const isMissed = c.status === 'missed' || c.status === 'rejected';
                  return (
                    <div
                      key={c.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={peer?.displayName || 'Group Call'}
                          avatarUrl={peer?.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#111115] dark:text-white truncate">
                            {peer ? peer.displayName : 'Group Call Room'}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            {isMissed ? (
                              <PhoneMissed className="w-3.5 h-3.5 text-rose-500" />
                            ) : isOutgoing ? (
                              <PhoneOutgoing className="w-3.5 h-3.5 text-[#4338CA]" />
                            ) : (
                              <PhoneIncoming className="w-3.5 h-3.5 text-emerald-500" />
                            )}
                            <span className="capitalize">{c.callType}</span>
                            <span>·</span>
                            <span className="capitalize">{c.status}</span>
                            {c.durationSec > 0 && (
                              <>
                                <span>·</span>
                                <span className="tabular-nums">
                                  {formatDuration(c.durationSec)}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <span>{formatRelativeTime(c.startedAt)}</span>
                          </p>
                        </div>
                      </div>

                      {peer && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onStartCall({
                                targetUser: peer,
                                callType: 'voice',
                                conversationId: c.conversationId,
                              })
                            }
                            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Voice call back"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onStartCall({
                                targetUser: peer,
                                callType: 'video',
                                conversationId: c.conversationId,
                              })
                            }
                            className="p-2 rounded-lg text-[#4338CA] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                            title="Video call back"
                          >
                            <Video className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Contacts & Group Call Rooms */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3.5">
            <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white">
              Start Direct Call
            </h2>
            {contacts.length === 0 ? (
              <p className="text-xs text-slate-500">No active contacts available yet.</p>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {contacts.slice(0, 12).map((person) => (
                  <div
                    key={person.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={person.displayName}
                        avatarUrl={person.avatarUrl}
                        size="sm"
                        ring={person.presenceStatus === 'online' ? 'online' : 'none'}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                          {person.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          @{person.username} · {person.presenceStatus}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({ targetUser: person, callType: 'voice' })
                        }
                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        title="Voice Call"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({ targetUser: person, callType: 'video' })
                        }
                        className="p-2 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white cursor-pointer"
                        title="Video Call"
                      >
                        <Video className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#4338CA]" />
              <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                Group Calling Rooms
              </h2>
            </div>
            {groupChannels.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create a group chat or join a community to launch group calls with all members.
              </p>
            ) : (
              <div className="space-y-2.5">
                {groupChannels.map((g) => {
                  const firstOther = g.members.find((m) => m.id !== user.id) || g.members[0];
                  return (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[#DFDDD5]/70 dark:border-[#27272A]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                          {g.name || 'Group Room'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {g.members.length} members
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          firstOther &&
                          onStartCall({
                            targetUser: {
                              id: firstOther.id,
                              displayName: g.name || 'Group Call',
                              username: `${g.members.length} participants`,
                            },
                            callType: 'group',
                            conversationId: g.id,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#111115] dark:bg-[#4338CA] text-white text-xs font-semibold cursor-pointer"
                      >
                        Start Call
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
