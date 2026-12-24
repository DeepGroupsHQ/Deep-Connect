import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, WebSocket } from 'ws';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { verifyAnyBearerTokenWithMeta } from '../middleware/auth.ts';
import {
  getBlockedSet,
  getConversationMemberIds,
  isConversationMember,
} from '../db/queries.ts';

interface ClientMeta {
  userId: number;
  sessionId: number | null;
  displayName: string;
  username: string;
  avatarUrl: string;
  ws: WebSocket;
}

class RealtimeHub {
  private socketsByUser = new Map<number, Set<WebSocket>>();
  private metaBySocket = new WeakMap<WebSocket, ClientMeta>();
  private liveRoomMembers = new Map<number, Set<number>>();
  private wss: WebSocketServer | null = null;

  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    if (!this.wss) {
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      this.wss!.emit('connection', ws, request);
    });
  }

  attach(_server?: HttpServer) {
    if (this.wss) return;
    this.wss = new WebSocketServer({ noServer: true });

    this.wss.on('connection', (ws) => {
      let authenticated = false;
      const authTimeout = setTimeout(() => {
        if (!authenticated && ws.readyState === WebSocket.OPEN) {
          ws.close(4001, 'Authentication timeout');
        }
      }, 15000);

      ws.on('message', async (raw) => {
        try {
          const text = raw.toString('utf8');
          if (text.length > 65536) return;
          const payload = JSON.parse(text) as {
            type?: string;
            token?: string;
            conversationId?: number;
            isTyping?: boolean;
            targetUserId?: number;
            callId?: number;
            callType?: string;
            roomId?: number;
            captionText?: string;
            language?: string;
            emoji?: string;
            sdp?: unknown;
            candidate?: unknown;
          };

          if (payload.type === 'auth' && typeof payload.token === 'string') {
            const authResult = await verifyAnyBearerTokenWithMeta(payload.token);
            const user = authResult?.user ?? null;
            if (!user || user.status === 'suspended') {
              ws.send(JSON.stringify({ type: 'auth:error', error: 'Unauthorized' }));
              ws.close(4003, 'Unauthorized');
              return;
            }
            authenticated = true;
            clearTimeout(authTimeout);

            const existingSet = this.socketsByUser.get(user.id) ?? new Set<WebSocket>();
            const wasOffline = existingSet.size === 0;
            existingSet.add(ws);
            this.socketsByUser.set(user.id, existingSet);
            this.metaBySocket.set(ws, {
              userId: user.id,
              sessionId: authResult?.sessionId ?? null,
              displayName: user.displayName,
              username: user.username,
              avatarUrl: user.avatarUrl,
              ws,
            });

            const nextPresence =
              user.presenceStatus === 'offline' ? 'online' : user.presenceStatus;

            if (wasOffline) {
              await db
                .update(users)
                .set({ presenceStatus: nextPresence, lastSeenAt: new Date() })
                .where(eq(users.id, user.id));
              if (user.showOnlineStatus) {
                this.broadcastAll({
                  type: 'presence:update',
                  userId: user.id,
                  presenceStatus: nextPresence,
                  lastSeenAt: new Date().toISOString(),
                });
              }
            }

            ws.send(
              JSON.stringify({
                type: 'auth:ok',
                userId: user.id,
                onlineUserIds: this.getOnlineUserIds(),
              }),
            );
            return;
          }

          if (!authenticated) return;
          const meta = this.metaBySocket.get(ws);
          if (!meta) return;

          if (
            payload.type === 'typing' &&
            typeof payload.conversationId === 'number'
          ) {
            const isTypingFlag = Boolean(payload.isTyping);
            if (isTypingFlag) {
              const [privacyRow] = await db
                .select({ showTypingIndicator: users.showTypingIndicator })
                .from(users)
                .where(eq(users.id, meta.userId))
                .limit(1);
              if (privacyRow && privacyRow.showTypingIndicator === false) {
                return;
              }
            }
            const member = await isConversationMember(
              payload.conversationId,
              meta.userId,
            );
            if (!member) return;
            const memberIds = await getConversationMemberIds(payload.conversationId);
            this.sendToUsers(
              memberIds.filter((id) => id !== meta.userId),
              {
                type: 'typing:update',
                conversationId: payload.conversationId,
                userId: meta.userId,
                displayName: meta.displayName,
                isTyping: isTypingFlag,
              },
            );
            return;
          }

          // Deep Live Room Real-Time Signaling & Live Captions
          if (payload.type === 'live:join-room' && typeof payload.roomId === 'number') {
            const set = this.liveRoomMembers.get(payload.roomId) ?? new Set<number>();
            set.add(meta.userId);
            this.liveRoomMembers.set(payload.roomId, set);
            this.broadcastToLiveRoom(payload.roomId, {
              type: 'live:peer-joined',
              roomId: payload.roomId,
              userId: meta.userId,
              displayName: meta.displayName,
              username: meta.username,
              avatarUrl: meta.avatarUrl,
            });
            return;
          }

          if (payload.type === 'live:leave-room' && typeof payload.roomId === 'number') {
            const set = this.liveRoomMembers.get(payload.roomId);
            if (set) {
              set.delete(meta.userId);
              if (set.size === 0) this.liveRoomMembers.delete(payload.roomId);
            }
            this.broadcastToLiveRoom(payload.roomId, {
              type: 'live:peer-left',
              roomId: payload.roomId,
              userId: meta.userId,
            });
            return;
          }

          if (
            payload.type === 'live:caption' &&
            typeof payload.roomId === 'number' &&
            typeof payload.captionText === 'string' &&
            payload.captionText.trim()
          ) {
            this.broadcastToLiveRoom(payload.roomId, {
              type: 'live:caption',
              roomId: payload.roomId,
              userId: meta.userId,
              speakerName: meta.displayName,
              text: payload.captionText.trim().slice(0, 500),
              language: typeof payload.language === 'string' ? payload.language.slice(0, 16) : 'en',
              timestamp: new Date().toISOString(),
            });
            return;
          }

          if (
            payload.type === 'live:reaction' &&
            typeof payload.roomId === 'number' &&
            typeof payload.emoji === 'string'
          ) {
            this.broadcastToLiveRoom(payload.roomId, {
              type: 'live:reaction',
              roomId: payload.roomId,
              userId: meta.userId,
              displayName: meta.displayName,
              emoji: payload.emoji.slice(0, 8),
              timestamp: new Date().toISOString(),
            });
            return;
          }

          if (
            payload.type &&
            ['live:webrtc-offer', 'live:webrtc-answer', 'live:webrtc-ice'].includes(payload.type) &&
            typeof payload.roomId === 'number' &&
            typeof payload.targetUserId === 'number'
          ) {
            this.sendToUser(payload.targetUserId, {
              type: payload.type,
              roomId: payload.roomId,
              fromUserId: meta.userId,
              fromDisplayName: meta.displayName,
              sdp: payload.sdp ?? null,
              candidate: payload.candidate ?? null,
            });
            return;
          }

          // Authenticated WebRTC Voice/Video Call Signaling & Live Call Captions Relay
          if (
            payload.type &&
            [
              'call:invite',
              'call:accept',
              'call:reject',
              'call:end',
              'call:caption',
              'webrtc:offer',
              'webrtc:answer',
              'webrtc:ice-candidate',
            ].includes(payload.type)
          ) {
            const { blockedByMe, blockedMe } = await getBlockedSet(meta.userId);
            const baseEvent = {
              type: payload.type,
              callId: payload.callId ?? null,
              callType:
                payload.callType === 'video' || payload.callType === 'group'
                  ? payload.callType
                  : 'voice',
              conversationId:
                typeof payload.conversationId === 'number'
                  ? payload.conversationId
                  : null,
              fromUserId: meta.userId,
              fromDisplayName: meta.displayName,
              fromUsername: meta.username,
              fromAvatarUrl: meta.avatarUrl,
              captionText:
                typeof payload.captionText === 'string'
                  ? payload.captionText.trim().slice(0, 500)
                  : undefined,
              language:
                typeof payload.language === 'string' ? payload.language.slice(0, 16) : undefined,
              sdp: payload.sdp ?? null,
              candidate: payload.candidate ?? null,
            };

            if (typeof payload.targetUserId === 'number' && payload.targetUserId > 0) {
              if (
                payload.targetUserId === meta.userId ||
                blockedByMe.has(payload.targetUserId) ||
                blockedMe.has(payload.targetUserId)
              ) {
                return;
              }
              this.sendToUser(payload.targetUserId, baseEvent);
              return;
            }

            if (typeof payload.conversationId === 'number') {
              const member = await isConversationMember(
                payload.conversationId,
                meta.userId,
              );
              if (!member) return;
              const memberIds = await getConversationMemberIds(payload.conversationId);
              const targets = memberIds.filter(
                (id) =>
                  id !== meta.userId && !blockedByMe.has(id) && !blockedMe.has(id),
              );
              this.sendToUsers(targets, baseEvent);
            }
          }
        } catch (err) {
          console.error('WebSocket message error:', err);
        }
      });

      ws.on('close', async () => {
        clearTimeout(authTimeout);
        const meta = this.metaBySocket.get(ws);
        if (!meta) return;
        const set = this.socketsByUser.get(meta.userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            this.socketsByUser.delete(meta.userId);
            for (const [roomId, members] of this.liveRoomMembers.entries()) {
              if (members.delete(meta.userId)) {
                this.broadcastToLiveRoom(roomId, {
                  type: 'live:peer-left',
                  roomId,
                  userId: meta.userId,
                });
                if (members.size === 0) this.liveRoomMembers.delete(roomId);
              }
            }
            try {
              const now = new Date();
              await db
                .update(users)
                .set({ presenceStatus: 'offline', lastSeenAt: now })
                .where(eq(users.id, meta.userId));
              this.broadcastAll({
                type: 'presence:update',
                userId: meta.userId,
                presenceStatus: 'offline',
                lastSeenAt: now.toISOString(),
              });
            } catch (err) {
              console.error('Failed to update offline presence:', err);
            }
          }
        }
      });
    });
  }

  broadcastToLiveRoom(roomId: number, event: Record<string, unknown>) {
    const members = this.liveRoomMembers.get(roomId);
    if (!members || members.size === 0) return;
    this.sendToUsers(Array.from(members), event);
  }

  getOnlineUserIds(): number[] {
    return Array.from(this.socketsByUser.keys());
  }

  sendToUser(userId: number, event: Record<string, unknown>) {
    const sockets = this.socketsByUser.get(userId);
    if (!sockets || sockets.size === 0) return;
    const encoded = JSON.stringify(event);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(encoded);
      }
    }
  }

  sendToUsers(userIds: number[], event: Record<string, unknown>) {
    const encoded = JSON.stringify(event);
    const seen = new Set<number>();
    for (const uid of userIds) {
      if (seen.has(uid)) continue;
      seen.add(uid);
      const sockets = this.socketsByUser.get(uid);
      if (!sockets) continue;
      for (const sock of sockets) {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(encoded);
        }
      }
    }
  }

  broadcastAll(event: Record<string, unknown>) {
    if (!this.wss) return;
    const encoded = JSON.stringify(event);
    for (const sockets of this.socketsByUser.values()) {
      for (const sock of sockets) {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(encoded);
        }
      }
    }
  }

  disconnectSession(sessionId: number) {
    const encoded = JSON.stringify({ type: 'session:revoked', sessionId });
    for (const sockets of this.socketsByUser.values()) {
      for (const sock of sockets) {
        const meta = this.metaBySocket.get(sock);
        if (meta && meta.sessionId === sessionId) {
          try {
            if (sock.readyState === WebSocket.OPEN) {
              sock.send(encoded);
              sock.close(4008, 'Session revoked');
            }
          } catch {
            // ignore closed socket
          }
        }
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();

