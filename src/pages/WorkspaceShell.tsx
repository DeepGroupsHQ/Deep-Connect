import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  Box,
  Brain,
  CircleDot,
  Command,
  Compass,
  Film,
  Globe,
  Grid,
  Home,
  Layers,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Music2,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Plus,
  QrCode,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { BrandLogo, UserAvatar } from '../components/BrandLogo.tsx';
import { TabErrorBoundary } from '../components/TabErrorBoundary.tsx';
import {
  CreateActionModal,
  type CreateActionKind,
} from '../components/workspace/CreateActionModal.tsx';
import { SocialFeedView } from '../components/workspace/SocialFeedView.tsx';
import { UpdatesView } from '../components/workspace/UpdatesView.tsx';
import { ChannelsView } from '../components/workspace/ChannelsView.tsx';
import { CommunitiesView } from '../components/workspace/CommunitiesView.tsx';
import { ReelsView } from '../components/workspace/ReelsView.tsx';
import { DiscoverView } from '../components/workspace/DiscoverView.tsx';
import {
  MessagesView,
  type SendMessageOptions,
} from '../components/workspace/MessagesView.tsx';
import { CallsView } from '../components/workspace/CallsView.tsx';
import { CallOverlay } from '../components/workspace/CallOverlay.tsx';
import { ContactsView } from '../components/workspace/ContactsView.tsx';
import { NotificationsView } from '../components/workspace/NotificationsView.tsx';
import { UserProfileView } from '../components/workspace/UserProfileView.tsx';
import { ProfileSecurityView } from '../components/workspace/ProfileSecurityView.tsx';
import { AdminDashboardView } from '../components/workspace/AdminDashboardView.tsx';
import { AIStudioView } from '../components/workspace/AIStudioView.tsx';
import { MapsExplorerView } from '../components/workspace/MapsExplorerView.tsx';
import { SpatialLabView } from '../components/workspace/SpatialLabView.tsx';
import { DeepMemoryView } from '../components/workspace/DeepMemoryView.tsx';
import { DeepLiveView } from '../components/workspace/DeepLiveView.tsx';
import { DeepCreatorView } from '../components/workspace/DeepCreatorView.tsx';
import { DeepIdView } from '../components/workspace/DeepIdView.tsx';
import { EcosystemHubDrawer } from '../components/workspace/EcosystemHubDrawer.tsx';
import { FloatingMusicPlayerBar } from '../components/workspace/FloatingMusicPlayerBar.tsx';
import { SpotifyPickerModal } from '../components/workspace/SpotifyPickerModal.tsx';
import { EcosystemProvider, useEcosystem } from '../contexts/EcosystemContext.tsx';
import { MusicPlayerProvider, useMusicPlayer } from '../contexts/MusicPlayerContext.tsx';
import {
  apiFetch,
  getActiveBearerToken,
  getWebSocketUrl,
} from '../lib/api.ts';
import { playNotificationSound } from '../lib/sounds.ts';
import {
  createEncryptedKeyBackup,
  decryptMessageText,
  encryptFileForChannel,
  encryptMessageText,
  ensureLocalIdentityKeys,
  generateChannelAesKey,
  generateIdentityKeyPair,
  restoreEncryptedKeyBackup,
  unwrapChannelKey,
  wrapChannelKeyForUser,
  type LoadedIdentityKeys,
} from '../lib/e2ee.ts';
import type { MapFocusPayload } from '../types/maps.ts';
import type {
  ActiveCallSession,
  ChannelKeysResponse,
  ChatMessage,
  ConversationSummary,
  DirectoryUser,
  LiveCaptionLine,
  NotificationItem,
  PollData,
  PublicRoute,
  UserProfile,
  WorkspaceTab,
} from '../types/deepconnect.ts';

interface WorkspaceShellProps {
  currentUser: UserProfile;
  theme: 'light' | 'dark';
  themeMode?: 'light' | 'dark' | 'system';
  onSetThemeMode?: (next: 'light' | 'dark' | 'system') => void;
  onToggleTheme: () => void;
  verificationCodePreview: string | null;
  onUserUpdated: (user: UserProfile) => void;
  onVerificationCodeIssued: (code: string | null) => void;
  onSignOut: () => Promise<void>;
  onVisitPublicPage: (route: PublicRoute) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export const WorkspaceShell: React.FC<WorkspaceShellProps> = (props) => {
  const initialProfileParam = (() => {
    try {
      return new URLSearchParams(window.location.search).get('profile');
    } catch {
      return null;
    }
  })();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    initialProfileParam ? 'profile' : 'feed',
  );

  return (
    <MusicPlayerProvider>
      <EcosystemProvider
        currentUser={props.currentUser}
        onUserUpdated={props.onUserUpdated}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onSetTheme={(nextTheme) => {
          if (nextTheme !== props.theme) props.onToggleTheme();
        }}
      >
        <WorkspaceShellInner
          {...props}
          initialProfileParam={initialProfileParam}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
        />
      </EcosystemProvider>
    </MusicPlayerProvider>
  );
};

interface WorkspaceShellInnerProps extends WorkspaceShellProps {
  initialProfileParam: string | null;
  activeTab: WorkspaceTab;
  setActiveTab: React.Dispatch<React.SetStateAction<WorkspaceTab>>;
}

const WorkspaceShellInner: React.FC<WorkspaceShellInnerProps> = ({
  currentUser,
  theme,
  onToggleTheme,
  verificationCodePreview,
  onUserUpdated,
  onVerificationCodeIssued,
  onSignOut,
  onVisitPublicPage,
  initialProfileParam,
  activeTab,
  setActiveTab,
}) => {
  const { t, voiceNavListening, voiceNavSupported, toggleVoiceNav, uiLanguage } = useEcosystem();
  const { openMusicBrowser, isPlaying: musicPlaying, currentTrack } = useMusicPlayer();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [hubDrawerOpen, setHubDrawerOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Create (+) action intent tokens for all 9 creation flows
  const [feedCreateIntent, setFeedCreateIntent] = useState<{
    kind: 'post' | 'story';
    token: number;
  } | null>(null);
  const [reelCreateToken, setReelCreateToken] = useState(0);
  const [communityCreateToken, setCommunityCreateToken] = useState(0);
  const [channelCreateToken, setChannelCreateToken] = useState(0);
  const [chatCreateIntent, setChatCreateIntent] = useState<{
    kind: 'group' | 'poll';
    token: number;
  } | null>(null);
  const [liveCreateIntent, setLiveCreateIntent] = useState<{
    kind: 'live' | 'event';
    token: number;
  } | null>(null);

  // Global Cmd+K / Ctrl+K shortcut for Command & Ecosystem Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setHubDrawerOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const [liveCaptions, setLiveCaptions] = useState<LiveCaptionLine[]>([]);
  const [liveRoomRefreshTick, setLiveRoomRefreshTick] = useState(0);
  const [callCaptions, setCallCaptions] = useState<LiveCaptionLine[]>([]);

  // Social navigation & AI->Maps handoff helpers
  const [feedHashtag, setFeedHashtag] = useState<string | null>(null);
  const [mapFocusPayload, setMapFocusPayload] = useState<MapFocusPayload | null>(null);
  const [viewingProfileTarget, setViewingProfileTarget] = useState<string | number>(
    initialProfileParam || currentUser.id,
  );

  // Messaging state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(
    null,
  );
  const [messagesByConv, setMessagesByConv] = useState<
    Record<number, ChatMessage[]>
  >({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingByConv, setTypingByConv] = useState<Record<number, number[]>>({});

  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // E2EE State
  const [identityKeys, setIdentityKeys] = useState<LoadedIdentityKeys | null>(null);
  const [keyMismatchWithServer, setKeyMismatchWithServer] = useState(false);
  const [decryptedPreviews, setDecryptedPreviews] = useState<Record<number, string>>({});
  const [, setKeyCacheTick] = useState(0);

  const identityKeysRef = useRef<LoadedIdentityKeys | null>(null);
  identityKeysRef.current = identityKeys;

  const channelKeysRef = useRef<Map<number, Map<number, CryptoKey>>>(new Map());
  const channelCurrentVersionRef = useRef<Map<number, number>>(new Map());

  const wsRef = useRef<WebSocket | null>(null);
  const activeConvRef = useRef<number | null>(null);
  activeConvRef.current = activeConversationId;
  const notificationSoundRef = useRef<string>(currentUser.notificationSound || 'chime');
  notificationSoundRef.current = currentUser.notificationSound || 'chime';

  // WebRTC Voice & Video Call State
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const [callConnectionState, setCallConnectionState] = useState<string>('new');
  const [hasTurnRelay, setHasTurnRelay] = useState(false);

  const activeCallRef = useRef<ActiveCallSession | null>(null);
  activeCallRef.current = activeCall;
  const rtcConfigRef = useRef<RTCConfiguration>(RTC_CONFIG);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  // Fetch real STUN / env-configured TURN ICE server configuration from backend
  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ iceServers: RTCIceServer[]; hasTurn: boolean }>('/api/webrtc/ice-servers')
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
          rtcConfigRef.current = { iceServers: res.iceServers };
          setHasTurnRelay(Boolean(res.hasTurn));
        }
      })
      .catch(() => {
        // Keep default Google STUN fallback
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // =========================================================================
  // WEBRTC VOICE & VIDEO CALLING ENGINE
  // =========================================================================

  const cleanupCallResources = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingIceCandidatesRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setMicMuted(false);
    setCameraOff(false);
    setScreenSharing(false);
    setCallError(null);
    setCallConnectionState('new');
  }, []);

  const sendWsSignal = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const acquireLocalMedia = useCallback(async (withVideo: boolean) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCallError('Media devices are unavailable in this browser context. Signaling remains active.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCallError(null);
      return stream;
    } catch {
      // Try audio-only fallback if camera failed
      if (withVideo) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
          localStreamRef.current = audioOnly;
          setLocalStream(audioOnly);
          setCameraOff(true);
          setCallError('Camera unavailable — continuing with voice audio.');
          return audioOnly;
        } catch {
          // fall through
        }
      }
      setCallError('Microphone/camera permission denied or unavailable.');
      return null;
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerUserId: number, callId: number | null, callType: 'voice' | 'video' | 'group', conversationId?: number | null) => {
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      pcRef.current = pc;
      setCallConnectionState('connecting');

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      const remote = new MediaStream();
      setRemoteStream(remote);

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setRemoteStream(event.streams[0]);
        } else {
          remote.addTrack(event.track);
          setRemoteStream(new MediaStream(remote.getTracks()));
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWsSignal({
            type: 'webrtc:ice-candidate',
            targetUserId: peerUserId > 0 ? peerUserId : undefined,
            conversationId: conversationId ?? undefined,
            callId,
            callType,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        const iceState = pc.iceConnectionState;
        if (iceState === 'connected' || iceState === 'completed') {
          setCallConnectionState('connected');
          setCallError(null);
        } else if (iceState === 'checking') {
          setCallConnectionState('connecting');
        } else if (iceState === 'disconnected') {
          setCallConnectionState('disconnected');
          setCallError('Network connection interrupted — attempting to reconnect WebRTC media...');
        } else if (iceState === 'failed') {
          setCallConnectionState('failed');
          setCallError(
            'Unable to traverse NAT/firewall for media. Configure TURN_SERVER_URL in environment variables for strict networks.',
          );
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        setCallConnectionState(state);
        if (state === 'connected') {
          setCallError(null);
          setActiveCall((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'active',
                  startedAt: prev.startedAt ?? Date.now(),
                }
              : prev,
          );
        } else if (state === 'failed') {
          setCallError('Peer media connection failed due to network error.');
        } else if (state === 'disconnected') {
          setCallError('Connection lost — waiting for peer to reconnect...');
        }
      };

      return pc;
    },
    [sendWsSignal],
  );

  const handleStartCall = useCallback(
    async (params: {
      targetUser: { id: number; displayName: string; username: string; avatarUrl?: string };
      callType: 'voice' | 'video' | 'group';
      conversationId?: number | null;
    }) => {
      cleanupCallResources();
      let createdCallId: number | null = null;
      try {
        const res = await apiFetch<{ call: { id: number } }>('/api/calls', {
          method: 'POST',
          body: JSON.stringify({
            calleeId: params.targetUser.id > 0 ? params.targetUser.id : undefined,
            conversationId: params.conversationId ?? undefined,
            callType: params.callType,
          }),
        });
        createdCallId = res.call.id;
      } catch (err) {
        setCallError(err instanceof Error ? err.message : 'Unable to initialize call record.');
      }

      const session: ActiveCallSession = {
        callId: createdCallId,
        callType: params.callType,
        conversationId: params.conversationId ?? null,
        peerUserId: params.targetUser.id,
        peerDisplayName: params.targetUser.displayName,
        peerUsername: params.targetUser.username,
        peerAvatarUrl: params.targetUser.avatarUrl,
        direction: 'outgoing',
        status: 'ringing',
      };
      setActiveCall(session);

      await acquireLocalMedia(params.callType !== 'voice');

      sendWsSignal({
        type: 'call:invite',
        targetUserId: params.targetUser.id > 0 ? params.targetUser.id : undefined,
        conversationId: params.conversationId ?? undefined,
        callId: createdCallId,
        callType: params.callType,
      });
    },
    [acquireLocalMedia, cleanupCallResources, sendWsSignal],
  );

  const handleAcceptCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current) return;

    await acquireLocalMedia(current.callType !== 'voice');
    createPeerConnection(
      current.peerUserId,
      current.callId,
      current.callType,
      current.conversationId,
    );

    setActiveCall((prev) =>
      prev ? { ...prev, status: 'connecting', startedAt: Date.now() } : prev,
    );

    sendWsSignal({
      type: 'call:accept',
      targetUserId: current.peerUserId > 0 ? current.peerUserId : undefined,
      conversationId: current.conversationId ?? undefined,
      callId: current.callId,
      callType: current.callType,
    });

    if (current.callId) {
      void apiFetch(`/api/calls/${current.callId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'active' }),
      }).catch(() => {});
    }
  }, [acquireLocalMedia, createPeerConnection, sendWsSignal]);

  const handleDeclineCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current) {
      sendWsSignal({
        type: 'call:reject',
        targetUserId: current.peerUserId > 0 ? current.peerUserId : undefined,
        conversationId: current.conversationId ?? undefined,
        callId: current.callId,
        callType: current.callType,
      });
      if (current.callId) {
        void apiFetch(`/api/calls/${current.callId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'rejected', durationSec: 0 }),
        }).catch(() => {});
      }
    }
    cleanupCallResources();
    setActiveCall(null);
  }, [cleanupCallResources, sendWsSignal]);

  const handleEndCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current) {
      sendWsSignal({
        type: 'call:end',
        targetUserId: current.peerUserId > 0 ? current.peerUserId : undefined,
        conversationId: current.conversationId ?? undefined,
        callId: current.callId,
        callType: current.callType,
      });
      const durationSec = current.startedAt
        ? Math.max(0, Math.floor((Date.now() - current.startedAt) / 1000))
        : 0;
      if (current.callId) {
        void apiFetch(`/api/calls/${current.callId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status:
              current.direction === 'outgoing' && current.status === 'ringing'
                ? 'missed'
                : 'ended',
            durationSec,
          }),
        }).catch(() => {});
      }
    }
    cleanupCallResources();
    setActiveCall(null);
  }, [cleanupCallResources, sendWsSignal]);

  const handleBlockAndReportCaller = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current) return;
    if (current.peerUserId > 0) {
      await Promise.all([
        apiFetch('/api/blocks', {
          method: 'POST',
          body: JSON.stringify({ targetUserId: current.peerUserId }),
        }).catch(() => {}),
        apiFetch('/api/reports', {
          method: 'POST',
          body: JSON.stringify({
            reportedUserId: current.peerUserId,
            reason: 'Abusive or unwanted call',
            details: `Reported during ${current.callType} call (call #${current.callId ?? 'live'}).`,
          }),
        }).catch(() => {}),
      ]);
    }
    if (current.direction === 'incoming' && current.status === 'ringing') {
      handleDeclineCall();
    } else {
      handleEndCall();
    }
  }, [handleDeclineCall, handleEndCall]);

  const handleToggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !micMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMicMuted(nextMuted);
  }, [micMuted]);

  const handleToggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !cameraOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setCameraOff(nextOff);
  }, [cameraOff]);

  const handleSwitchCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    const nextFacing = facingModeRef.current === 'user' ? 'environment' : 'user';
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      const newVideoTrack = nextStream.getVideoTracks()[0];
      if (!newVideoTrack) return;
      facingModeRef.current = nextFacing;

      if (pcRef.current) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newVideoTrack);
      }
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        localStreamRef.current.addTrack(newVideoTrack);
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }
      setCameraOff(false);
      setCallError(null);
    } catch {
      setCallError('No secondary camera detected on this device.');
    }
  }, []);

  const handleToggleScreenShare = useCallback(async () => {
    if (screenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      setScreenSharing(false);
      // Restore camera track if available
      const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      if (pcRef.current && camTrack) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(camTrack).catch(() => {});
      }
      if (localStreamRef.current) {
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCallError('Screen sharing is not supported in this browser.');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;
      setScreenSharing(true);

      if (pcRef.current) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pcRef.current.addTrack(screenTrack, displayStream);
        }
      }
      setLocalStream(displayStream);
      screenTrack.onended = () => {
        screenStreamRef.current = null;
        setScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
        if (pcRef.current && camTrack) {
          const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) void sender.replaceTrack(camTrack).catch(() => {});
        }
        if (localStreamRef.current) {
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }
      };
    } catch {
      setCallError('Screen sharing cancelled or denied.');
    }
  }, [screenSharing]);

  useEffect(() => {
    return () => {
      cleanupCallResources();
    };
  }, [cleanupCallResources]);

  // =========================================================================
  // E2EE IDENTITY INITIALIZATION & CHANNEL KEY MANAGEMENT
  // =========================================================================

  useEffect(() => {
    let cancelled = false;

    const initE2ee = async () => {
      try {
        const result = await ensureLocalIdentityKeys(
          currentUser.id,
          currentUser.e2eeKeyFingerprint,
        );
        if (cancelled) return;

        setIdentityKeys(result.keys);
        identityKeysRef.current = result.keys;

        if (
          result.shouldPublishPublicKey ||
          (!currentUser.hasE2eeBackup && result.mismatchWithServer)
        ) {
          const updated = await apiFetch<{ user: UserProfile }>('/api/e2ee/public-key', {
            method: 'PUT',
            body: JSON.stringify({
              publicKeyJwk: result.keys.publicKeyJwk,
              fingerprint: result.keys.fingerprint,
            }),
          });
          if (!cancelled) {
            onUserUpdated(updated.user);
            setKeyMismatchWithServer(false);
          }
        } else {
          setKeyMismatchWithServer(result.mismatchWithServer);
        }
      } catch (err) {
        console.error('Failed to initialize Web Crypto E2EE keys:', err);
      }
    };

    void initE2ee();
    return () => {
      cancelled = true;
    };
  }, [currentUser.id]);

  const getCachedChannelKey = useCallback(
    (conversationId: number, keyVersion?: number | null): CryptoKey | null => {
      const verMap = channelKeysRef.current.get(conversationId);
      if (!verMap) return null;
      const targetVer =
        keyVersion ?? channelCurrentVersionRef.current.get(conversationId) ?? 1;
      return verMap.get(targetVer) ?? null;
    },
    [],
  );

  const ensureChannelKeysSynced = useCallback(
    async (convId: number): Promise<{ key: CryptoKey; keyVersion: number } | null> => {
      const myIdentity = identityKeysRef.current;
      if (!myIdentity) return null;

      const data = await apiFetch<ChannelKeysResponse>(
        `/api/conversations/${convId}/keys`,
      );

      let verMap = channelKeysRef.current.get(convId);
      if (!verMap) {
        verMap = new Map<number, CryptoKey>();
        channelKeysRef.current.set(convId, verMap);
      }
      channelCurrentVersionRef.current.set(convId, data.currentKeyVersion);

      for (const item of data.myKeys) {
        if (!verMap.has(item.keyVersion)) {
          try {
            const unwrapped = await unwrapChannelKey(
              item.wrappedKey,
              myIdentity.privateKey,
            );
            verMap.set(item.keyVersion, unwrapped);
          } catch {
            // Wrapped for another device key
          }
        }
      }

      let activeKey = verMap.get(data.currentKeyVersion) ?? null;

      if (!activeKey && data.myKeys.length === 0) {
        const freshKey = await generateChannelAesKey();
        const wrappedEntries: Array<{ userId: number; wrappedKey: string }> = [];

        for (const member of data.members) {
          const pubJwk =
            member.userId === currentUser.id
              ? myIdentity.publicKeyJwk
              : member.e2eePublicKey;
          if (!pubJwk) continue;
          try {
            const wrapped = await wrapChannelKeyForUser(freshKey, pubJwk);
            wrappedEntries.push({ userId: member.userId, wrappedKey: wrapped });
          } catch {
            // ignore invalid key
          }
        }

        if (wrappedEntries.length > 0) {
          await apiFetch(`/api/conversations/${convId}/keys`, {
            method: 'POST',
            body: JSON.stringify({
              keyVersion: data.currentKeyVersion,
              keys: wrappedEntries,
            }),
          });
        }
        verMap.set(data.currentKeyVersion, freshKey);
        activeKey = freshKey;
      } else if (activeKey) {
        const missingMembers = data.members.filter(
          (m) => !m.hasCurrentKey && Boolean(m.e2eePublicKey),
        );
        if (missingMembers.length > 0) {
          const wrappedForMissing: Array<{ userId: number; wrappedKey: string }> = [];
          for (const m of missingMembers) {
            if (!m.e2eePublicKey) continue;
            try {
              const wrapped = await wrapChannelKeyForUser(activeKey, m.e2eePublicKey);
              wrappedForMissing.push({ userId: m.userId, wrappedKey: wrapped });
            } catch {
              // ignore
            }
          }
          if (wrappedForMissing.length > 0) {
            await apiFetch(`/api/conversations/${convId}/keys`, {
              method: 'POST',
              body: JSON.stringify({
                keyVersion: data.currentKeyVersion,
                keys: wrappedForMissing,
              }),
            });
          }
        }
      }

      setKeyCacheTick((t) => t + 1);
      if (!activeKey) return null;
      return { key: activeKey, keyVersion: data.currentKeyVersion };
    },
    [currentUser.id],
  );

  const decryptMessageItem = useCallback(
    async (convId: number, msg: ChatMessage): Promise<ChatMessage> => {
      if (msg.deletedAt) {
        return { ...msg, decryptedBody: '', decryptionError: false };
      }
      if (!msg.isEncrypted || !msg.ciphertext || !msg.iv) {
        return msg;
      }
      const kv = msg.keyVersion || 1;
      const key = getCachedChannelKey(convId, kv);
      if (!key) {
        return { ...msg, decryptedBody: null, decryptionError: true };
      }
      try {
        const plain = await decryptMessageText(
          key,
          convId,
          kv,
          msg.ciphertext,
          msg.iv,
        );
        return { ...msg, decryptedBody: plain, decryptionError: false };
      } catch {
        return { ...msg, decryptedBody: null, decryptionError: true };
      }
    },
    [getCachedChannelKey],
  );

  const decryptMessageBatch = useCallback(
    async (convId: number, list: ChatMessage[]): Promise<ChatMessage[]> => {
      return Promise.all(list.map((m) => decryptMessageItem(convId, m)));
    },
    [decryptMessageItem],
  );

  // =========================================================================
  // STANDARD DATA LOADERS
  // =========================================================================

  const refreshConversations = useCallback(async () => {
    try {
      const data = await apiFetch<{ conversations?: ConversationSummary[] }>(
        '/api/conversations',
      );
      const list = Array.isArray(data.conversations) ? data.conversations : [];
      setConversations(list);

      const previewUpdates: Record<number, string> = {};
      await Promise.all(
        list.map(async (c) => {
          if (
            c.lastMessage &&
            !c.lastMessage.deletedAt &&
            c.lastMessage.isEncrypted &&
            c.lastMessage.ciphertext &&
            c.lastMessage.iv
          ) {
            const key = getCachedChannelKey(c.id, c.lastMessage.keyVersion || 1);
            if (key) {
              try {
                const plain = await decryptMessageText(
                  key,
                  c.id,
                  c.lastMessage.keyVersion || 1,
                  c.lastMessage.ciphertext,
                  c.lastMessage.iv,
                );
                if (plain) previewUpdates[c.id] = plain;
              } catch {
                // fallback preview
              }
            }
          }
        }),
      );
      if (Object.keys(previewUpdates).length > 0) {
        setDecryptedPreviews((prev) => ({ ...prev, ...previewUpdates }));
      }
    } catch {
      // handled cleanly in UI
    }
  }, [getCachedChannelKey]);

  const refreshDirectory = useCallback(async (q = '') => {
    setLoadingDirectory(true);
    try {
      const url = q.trim()
        ? `/api/users?q=${encodeURIComponent(q.trim())}`
        : '/api/users';
      const data = await apiFetch<{ users?: DirectoryUser[] }>(url);
      setDirectoryUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      // prevent unhandled promise rejection on transient network errors
    } finally {
      setLoadingDirectory(false);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await apiFetch<{ notifications?: NotificationItem[] }>(
        '/api/notifications',
      );
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
    } catch {
      // ignore transient errors
    }
  }, []);

  const markConversationRead = useCallback(
    async (convId: number, lastMessageId: number) => {
      try {
        await apiFetch(`/api/conversations/${convId}/read`, {
          method: 'POST',
          body: JSON.stringify({ messageId: lastMessageId }),
        });
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)),
        );
      } catch {
        // non-blocking
      }
    },
    [],
  );

  const loadMessagesForConversation = useCallback(
    async (convId: number) => {
      setLoadingMessages(true);
      try {
        await ensureChannelKeysSynced(convId);
        const data = await apiFetch<{ messages?: ChatMessage[] }>(
          `/api/conversations/${convId}/messages`,
        );
        const list = Array.isArray(data.messages) ? data.messages : [];
        const decrypted = await decryptMessageBatch(convId, list);
        setMessagesByConv((prev) => ({ ...prev, [convId]: decrypted }));

        const latest = decrypted[decrypted.length - 1];
        if (latest) {
          if (latest.isEncrypted && latest.decryptedBody) {
            setDecryptedPreviews((prev) => ({
              ...prev,
              [convId]: latest.decryptedBody!,
            }));
          }
          void markConversationRead(convId, latest.id);
        }
      } catch {
        // prevent unhandled promise rejection when conversation load fails
      } finally {
        setLoadingMessages(false);
      }
    },
    [decryptMessageBatch, ensureChannelKeysSynced, markConversationRead],
  );

  useEffect(() => {
    void refreshConversations();
    void refreshDirectory();
    void refreshNotifications();
  }, [refreshConversations, refreshDirectory, refreshNotifications]);

  useEffect(() => {
    if (activeConversationId && identityKeys) {
      void loadMessagesForConversation(activeConversationId);
    }
  }, [activeConversationId, identityKeys, loadMessagesForConversation]);

  // =========================================================================
  // REAL-TIME WEBSOCKET SYNC (MESSAGING + WEBRTC SIGNALING + NOTIFICATIONS)
  // =========================================================================

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let authRetryCount = 0;

    const connect = async (forceRefresh = false) => {
      if (closed) return;
      const token = await getActiveBearerToken(forceRefresh);
      if (!token || closed) return;

      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data as string) as {
            type?: string;
            conversationId?: number;
            messageId?: number;
            message?: ChatMessage;
            reactions?: Array<{ emoji: string; count: number; reactedByMe: boolean }>;
            pollId?: number;
            poll?: PollData;
            userId?: number;
            presenceStatus?: string;
            lastSeenAt?: string | null;
            isTyping?: boolean;
            lastReadMessageId?: number;
            notification?: NotificationItem;
            // WebRTC Signaling fields
            callId?: number | null;
            callType?: 'voice' | 'video' | 'group';
            fromUserId?: number;
            fromDisplayName?: string;
            fromUsername?: string;
            fromAvatarUrl?: string;
            sdp?: RTCSessionDescriptionInit;
            candidate?: RTCIceCandidateInit;
            // Deep Live & Call Caption fields
            roomId?: number;
            displayName?: string;
            text?: string;
            lang?: string;
            createdAt?: string;
          };

          if (data.type === 'message:created' && data.message && data.conversationId) {
            const convId = data.conversationId;
            if (
              data.message.isEncrypted &&
              !getCachedChannelKey(convId, data.message.keyVersion || 1)
            ) {
              await ensureChannelKeysSynced(convId);
            }
            const decryptedMsg = await decryptMessageItem(convId, data.message);

            setMessagesByConv((prev) => {
              const existing = prev[convId] ?? [];
              if (existing.some((m) => m.id === decryptedMsg.id)) return prev;
              return { ...prev, [convId]: [...existing, decryptedMsg] };
            });

            if (decryptedMsg.isEncrypted && decryptedMsg.decryptedBody) {
              setDecryptedPreviews((prev) => ({
                ...prev,
                [convId]: decryptedMsg.decryptedBody!,
              }));
            }

            if (decryptedMsg.senderId !== currentUser.id) {
              playNotificationSound(notificationSoundRef.current);
              if (activeConvRef.current === convId) {
                void markConversationRead(convId, decryptedMsg.id);
              }
            }
            void refreshConversations();
          }

          if (
            data.type === 'message:reaction' &&
            typeof data.conversationId === 'number' &&
            typeof data.messageId === 'number' &&
            Array.isArray(data.reactions)
          ) {
            const convId = data.conversationId;
            const msgId = data.messageId;
            const nextReactions = data.reactions;
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] ?? []).map((m) =>
                m.id === msgId ? { ...m, reactions: nextReactions } : m,
              ),
            }));
          }

          if (
            data.type === 'poll:updated' &&
            typeof data.conversationId === 'number' &&
            typeof data.pollId === 'number' &&
            data.poll
          ) {
            const convId = data.conversationId;
            const pId = data.pollId;
            const updatedPoll = data.poll;
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] ?? []).map((m) =>
                m.pollId === pId ? { ...m, poll: updatedPoll } : m,
              ),
            }));
          }

          if (data.type === 'message:updated' && data.message && data.conversationId) {
            const convId = data.conversationId;
            const decryptedMsg = await decryptMessageItem(convId, data.message);
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] ?? []).map((m) =>
                m.id === decryptedMsg.id ? { ...m, ...decryptedMsg } : m,
              ),
            }));
            void refreshConversations();
          }

          if (
            data.type === 'message:deleted' &&
            typeof data.messageId === 'number' &&
            typeof data.conversationId === 'number'
          ) {
            const convId = data.conversationId;
            const delId = data.messageId;
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] ?? []).map((m) =>
                m.id === delId
                  ? {
                      ...m,
                      body: '',
                      decryptedBody: '',
                      ciphertext: null,
                      attachmentUrl: null,
                      deletedAt: new Date().toISOString(),
                    }
                  : m,
              ),
            }));
            void refreshConversations();
          }

          if (data.type === 'e2ee:keys-updated' && typeof data.conversationId === 'number') {
            const convId = data.conversationId;
            await ensureChannelKeysSynced(convId);
            if (activeConvRef.current === convId) {
              void loadMessagesForConversation(convId);
            }
            void refreshConversations();
          }

          if (data.type === 'e2ee:public-key' && typeof data.userId === 'number') {
            if (activeConvRef.current) {
              void ensureChannelKeysSynced(activeConvRef.current);
            }
            void refreshConversations();
          }

          if (data.type === 'conversation:updated') {
            void refreshConversations();
          }

          if (data.type === 'presence:update' && typeof data.userId === 'number') {
            const uid = data.userId;
            const status = data.presenceStatus || 'offline';
            const lastSeen = data.lastSeenAt ?? null;
            setDirectoryUsers((prev) =>
              prev.map((u) =>
                u.id === uid
                  ? { ...u, presenceStatus: status, lastSeenAt: lastSeen }
                  : u,
              ),
            );
            setConversations((prev) =>
              prev.map((c) => ({
                ...c,
                members: c.members.map((m) =>
                  m.id === uid
                    ? { ...m, presenceStatus: status, lastSeenAt: lastSeen }
                    : m,
                ),
              })),
            );
          }

          if (
            data.type === 'typing:update' &&
            typeof data.conversationId === 'number' &&
            typeof data.userId === 'number'
          ) {
            const cId = data.conversationId;
            const uId = data.userId;
            setTypingByConv((prev) => {
              const current = prev[cId] ?? [];
              const next = data.isTyping
                ? Array.from(new Set([...current, uId]))
                : current.filter((id) => id !== uId);
              return { ...prev, [cId]: next };
            });
          }

          if (
            data.type === 'message:read' &&
            typeof data.conversationId === 'number' &&
            typeof data.userId === 'number' &&
            typeof data.lastReadMessageId === 'number'
          ) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === data.conversationId
                  ? {
                      ...c,
                      members: c.members.map((m) =>
                        m.id === data.userId
                          ? { ...m, lastReadMessageId: data.lastReadMessageId! }
                          : m,
                      ),
                    }
                  : c,
              ),
            );
          }

          if (data.type === 'notification:created' && data.notification) {
            const incomingNotif = data.notification;
            setNotifications((prev) => {
              if (prev.some((n) => n.id === incomingNotif.id)) return prev;
              return [incomingNotif, ...prev];
            });
            try {
              if (
                typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted' &&
                localStorage.getItem('dc_browser_push') === '1' &&
                document.visibilityState !== 'visible'
              ) {
                new Notification(incomingNotif.title || 'Deep Connect', {
                  body: incomingNotif.body || 'New activity on Deep Connect',
                });
              }
            } catch {
              // ignore browser notification failures
            }
          }

          // =================================================================
          // WEBRTC CALL SIGNALING HANDLERS
          // =================================================================
          if (data.type === 'call:invite' && typeof data.fromUserId === 'number') {
            if (activeCallRef.current) {
              // Busy on another call
              sendWsSignal({
                type: 'call:reject',
                targetUserId: data.fromUserId,
                callId: data.callId ?? null,
                callType: data.callType || 'voice',
              });
              return;
            }
            setActiveCall({
              callId: data.callId ?? null,
              callType: data.callType || 'voice',
              conversationId: data.conversationId ?? null,
              peerUserId: data.fromUserId,
              peerDisplayName: data.fromDisplayName || 'Deep Connect User',
              peerUsername: data.fromUsername || 'member',
              peerAvatarUrl: data.fromAvatarUrl,
              direction: 'incoming',
              status: 'ringing',
            });
          }

          if (data.type === 'call:accept' && typeof data.fromUserId === 'number') {
            const current = activeCallRef.current;
            if (!current) return;
            setActiveCall((prev) =>
              prev
                ? {
                    ...prev,
                    peerUserId: data.fromUserId!,
                    status: 'connecting',
                    startedAt: Date.now(),
                  }
                : prev,
            );
            const pc = createPeerConnection(
              data.fromUserId,
              current.callId,
              current.callType,
              current.conversationId,
            );
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWsSignal({
              type: 'webrtc:offer',
              targetUserId: data.fromUserId,
              conversationId: current.conversationId ?? undefined,
              callId: current.callId,
              callType: current.callType,
              sdp: offer,
            });
          }

          if (
            data.type === 'webrtc:offer' &&
            data.sdp &&
            typeof data.fromUserId === 'number'
          ) {
            const current = activeCallRef.current;
            if (!current) return;
            const pc =
              pcRef.current ??
              createPeerConnection(
                data.fromUserId,
                current.callId,
                current.callType,
                current.conversationId,
              );
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            for (const cand of pendingIceCandidatesRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceCandidatesRef.current = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWsSignal({
              type: 'webrtc:answer',
              targetUserId: data.fromUserId,
              conversationId: current.conversationId ?? undefined,
              callId: current.callId,
              callType: current.callType,
              sdp: answer,
            });
            setActiveCall((prev) =>
              prev
                ? { ...prev, status: 'active', startedAt: prev.startedAt ?? Date.now() }
                : prev,
            );
          }

          if (data.type === 'webrtc:answer' && data.sdp && pcRef.current) {
            await pcRef.current.setRemoteDescription(
              new RTCSessionDescription(data.sdp),
            );
            for (const cand of pendingIceCandidatesRef.current) {
              await pcRef.current
                .addIceCandidate(new RTCIceCandidate(cand))
                .catch(() => {});
            }
            pendingIceCandidatesRef.current = [];
            setActiveCall((prev) =>
              prev
                ? { ...prev, status: 'active', startedAt: prev.startedAt ?? Date.now() }
                : prev,
            );
          }

          if (data.type === 'webrtc:ice-candidate' && data.candidate) {
            if (pcRef.current && pcRef.current.remoteDescription) {
              await pcRef.current
                .addIceCandidate(new RTCIceCandidate(data.candidate))
                .catch(() => {});
            } else {
              pendingIceCandidatesRef.current.push(data.candidate);
            }
          }

          if (data.type === 'call:reject' || data.type === 'call:end') {
            cleanupCallResources();
            setActiveCall(null);
            setCallCaptions([]);
          }

          if (data.type === 'call:caption' && typeof data.text === 'string' && data.text.trim()) {
            const line: LiveCaptionLine = {
              id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              userId: data.fromUserId || data.userId || 0,
              speakerName: data.fromDisplayName || data.displayName || 'Caller',
              text: data.text.trim(),
              language: data.lang || 'en',
              timestamp: data.createdAt || new Date().toISOString(),
            };
            setCallCaptions((prev) => [...prev.slice(-24), line]);
          }

          if (data.type === 'live:caption' && typeof data.text === 'string' && data.text.trim()) {
            const line: LiveCaptionLine = {
              id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              userId: data.userId || data.fromUserId || 0,
              speakerName: data.displayName || data.fromDisplayName || 'Speaker',
              text: data.text.trim(),
              language: data.lang || 'en',
              timestamp: data.createdAt || new Date().toISOString(),
            };
            setLiveCaptions((prev) => [...prev.slice(-40), line]);
          }

          if (
            data.type === 'live:participants' ||
            data.type === 'live:room-updated' ||
            data.type === 'live:user-joined' ||
            data.type === 'live:user-left'
          ) {
            setLiveRoomRefreshTick((n) => n + 1);
          }
        } catch {
          // ignore malformed payload
        }
      };

      ws.onclose = (ev) => {
        if (closed) return;
        const shouldRefreshToken = ev.code === 4003;
        if (shouldRefreshToken) {
          authRetryCount += 1;
          if (authRetryCount > 2) return;
        }
        const delay = shouldRefreshToken ? 600 : Math.min(1000 * Math.pow(2, attempt), 15000);
        attempt += 1;
        reconnectTimer = window.setTimeout(() => {
          void connect(shouldRefreshToken);
        }, delay);
      };
    };

    void connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [
    cleanupCallResources,
    createPeerConnection,
    currentUser.id,
    decryptMessageItem,
    ensureChannelKeysSynced,
    getCachedChannelKey,
    loadMessagesForConversation,
    markConversationRead,
    refreshConversations,
    sendWsSignal,
  ]);

  // =========================================================================
  // E2EE ENCRYPTED MESSAGE SENDING, EDITING & DELETION
  // =========================================================================

  const handleSendMessage = async (
    conversationId: number,
    body: string,
    file?: File | null,
    options?: SendMessageOptions,
  ) => {
    const token = await getActiveBearerToken();
    if (!token) throw new Error('Session expired. Please sign in again.');

    const keyContext = await ensureChannelKeysSynced(conversationId);
    if (!keyContext) {
      throw new Error(
        'Channel encryption key is not available on this device. Restore your key backup in Settings or rotate the channel key.',
      );
    }

    const encryptedMsg = await encryptMessageText(
      keyContext.key,
      conversationId,
      keyContext.keyVersion,
      body,
    );

    const messageType = file
      ? file.type.startsWith('audio/')
        ? 'voice'
        : file.type.startsWith('video/')
          ? 'video'
          : file.type.startsWith('image/')
            ? 'image'
            : 'document'
      : options?.contactCardJson
        ? 'contact'
        : options?.locationLat
          ? 'location'
          : 'text';

    let data: { message?: ChatMessage; error?: string };
    if (file) {
      options?.onUploadProgress?.(12);
      const { encryptedBlob, iv: attachmentIv } = await encryptFileForChannel(
        keyContext.key,
        conversationId,
        keyContext.keyVersion,
        file,
      );
      options?.onUploadProgress?.(25);
      const form = new FormData();
      form.append('isEncrypted', 'true');
      form.append('ciphertext', encryptedMsg.ciphertext);
      form.append('iv', encryptedMsg.iv);
      form.append('keyVersion', String(encryptedMsg.keyVersion));
      form.append('messageType', messageType);
      if (options?.replyToMessageId) {
        form.append('replyToMessageId', String(options.replyToMessageId));
      }
      if (options?.forwardedFromId) {
        form.append('forwardedFromId', String(options.forwardedFromId));
      }
      if (options?.contactCardJson) {
        form.append('contactCardJson', options.contactCardJson);
      }
      if (options?.richCardJson) {
        form.append('richCardJson', options.richCardJson);
      }
      form.append('attachmentEncrypted', 'true');
      form.append('attachmentIv', attachmentIv);
      form.append('originalAttachmentMime', file.type || 'application/octet-stream');
      form.append('originalAttachmentName', file.name);
      form.append('file', encryptedBlob, `${file.name}.enc`);

      data = await new Promise<{ message?: ChatMessage; error?: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `/api/conversations/${conversationId}/messages`, true);
        xhr.withCredentials = true;
        xhr.setRequestHeader('X-Requested-With', 'DeepConnect');
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('X-Firebase-Id-Token', token);
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            const pct = Math.min(98, 25 + Math.round((evt.loaded / evt.total) * 73));
            options?.onUploadProgress?.(pct);
          }
        };
        xhr.onload = () => {
          let parsed: { message?: ChatMessage; error?: string } = {};
          try {
            parsed = JSON.parse(xhr.responseText || '{}') as {
              message?: ChatMessage;
              error?: string;
            };
          } catch {
            // ignore parse error
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            options?.onUploadProgress?.(100);
            resolve(parsed);
          } else {
            reject(new Error(parsed.error || `Upload failed (${xhr.status}).`));
          }
        };
        xhr.onerror = () => reject(new Error('Network error while uploading attachment.'));
        xhr.send(form);
      });
    } else {
      data = await apiFetch<{ message?: ChatMessage; error?: string }>(
        `/api/conversations/${conversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            isEncrypted: true,
            ciphertext: encryptedMsg.ciphertext,
            iv: encryptedMsg.iv,
            keyVersion: encryptedMsg.keyVersion,
            messageType,
            replyToMessageId: options?.replyToMessageId ?? undefined,
            forwardedFromId: options?.forwardedFromId ?? undefined,
            locationLat: options?.locationLat ?? undefined,
            locationLng: options?.locationLng ?? undefined,
            locationLabel: options?.locationLabel ?? undefined,
            isLiveLocation: options?.isLiveLocation ?? undefined,
            liveLocationDurationMin: options?.liveLocationDurationMin ?? undefined,
            contactCardJson: options?.contactCardJson ?? undefined,
            richCardJson: options?.richCardJson ?? undefined,
          }),
        },
      );
    }

    const created: ChatMessage = {
      ...(data.message as ChatMessage),
      decryptedBody: body,
      decryptionError: false,
    };

    setMessagesByConv((prev) => {
      const existing = prev[conversationId] ?? [];
      if (existing.some((m) => m.id === created.id)) return prev;
      return { ...prev, [conversationId]: [...existing, created] };
    });
    if (body) {
      setDecryptedPreviews((prev) => ({ ...prev, [conversationId]: body }));
    }
    await refreshConversations();
  };

  const handleEditMessage = async (
    conversationId: number,
    messageId: number,
    newBody: string,
  ) => {
    const keyContext = await ensureChannelKeysSynced(conversationId);
    let payload: Record<string, unknown>;
    if (keyContext) {
      const enc = await encryptMessageText(
        keyContext.key,
        conversationId,
        keyContext.keyVersion,
        newBody,
      );
      payload = {
        isEncrypted: true,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        keyVersion: enc.keyVersion,
      };
    } else {
      payload = { body: newBody };
    }

    const data = await apiFetch<{ message: ChatMessage }>(
      `/api/messages/${messageId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );

    setMessagesByConv((prev) => ({
      ...prev,
      [conversationId]: (prev[conversationId] ?? []).map((m) =>
        m.id === messageId
          ? {
              ...m,
              ...data.message,
              decryptedBody: newBody,
              decryptionError: false,
            }
          : m,
      ),
    }));
    await refreshConversations();
  };

  const handleDeleteMessage = async (messageId: number) => {
    await apiFetch(`/api/messages/${messageId}`, { method: 'DELETE' });
    setMessagesByConv((prev) => {
      const next: Record<number, ChatMessage[]> = {};
      for (const [cid, list] of Object.entries(prev)) {
        next[Number(cid)] = list.map((m) =>
          m.id === messageId
            ? {
                ...m,
                body: '',
                decryptedBody: '',
                ciphertext: null,
                attachmentUrl: null,
                deletedAt: new Date().toISOString(),
              }
            : m,
        );
      }
      return next;
    });
    await refreshConversations();
  };

  const handleRotateChannelKey = async (conversationId: number) => {
    const myIdentity = identityKeysRef.current;
    if (!myIdentity) throw new Error('Local encryption identity is not initialized.');

    const keyInfo = await apiFetch<ChannelKeysResponse>(
      `/api/conversations/${conversationId}/keys`,
    );
    const nextAesKey = await generateChannelAesKey();
    const wrappedEntries: Array<{ userId: number; wrappedKey: string }> = [];

    for (const member of keyInfo.members) {
      const pubJwk =
        member.userId === currentUser.id
          ? myIdentity.publicKeyJwk
          : member.e2eePublicKey;
      if (!pubJwk) continue;
      const wrapped = await wrapChannelKeyForUser(nextAesKey, pubJwk);
      wrappedEntries.push({ userId: member.userId, wrappedKey: wrapped });
    }

    const updated = await apiFetch<ChannelKeysResponse>(
      `/api/conversations/${conversationId}/keys`,
      {
        method: 'POST',
        body: JSON.stringify({ rotate: true, keys: wrappedEntries }),
      },
    );

    let verMap = channelKeysRef.current.get(conversationId);
    if (!verMap) {
      verMap = new Map<number, CryptoKey>();
      channelKeysRef.current.set(conversationId, verMap);
    }
    verMap.set(updated.currentKeyVersion, nextAesKey);
    channelCurrentVersionRef.current.set(conversationId, updated.currentKeyVersion);
    setKeyCacheTick((t) => t + 1);
    await refreshConversations();
  };

  const handleSaveKeyBackup = async (passphrase: string) => {
    const myIdentity = identityKeysRef.current;
    if (!myIdentity) throw new Error('Local identity key not ready.');
    const encryptedBackup = await createEncryptedKeyBackup(myIdentity, passphrase);
    const res = await apiFetch<{ user: UserProfile }>('/api/e2ee/backup', {
      method: 'PUT',
      body: JSON.stringify({ encryptedBackup }),
    });
    onUserUpdated(res.user);
  };

  const handleRestoreKeyBackup = async (passphrase: string) => {
    const res = await apiFetch<{ encryptedBackup: string | null }>('/api/e2ee/backup');
    if (!res.encryptedBackup) {
      throw new Error('No encrypted key backup exists for this account.');
    }
    const restored = await restoreEncryptedKeyBackup(
      res.encryptedBackup,
      passphrase,
      currentUser.id,
    );
    setIdentityKeys(restored);
    identityKeysRef.current = restored;
    setKeyMismatchWithServer(false);
    channelKeysRef.current.clear();
    setKeyCacheTick((t) => t + 1);
    if (activeConversationId) {
      await loadMessagesForConversation(activeConversationId);
    }
    await refreshConversations();
  };

  const handleRegenerateIdentityKey = async () => {
    const fresh = await generateIdentityKeyPair(currentUser.id);
    const updated = await apiFetch<{ user: UserProfile }>('/api/e2ee/public-key', {
      method: 'PUT',
      body: JSON.stringify({
        publicKeyJwk: fresh.publicKeyJwk,
        fingerprint: fresh.fingerprint,
      }),
    });
    setIdentityKeys(fresh);
    identityKeysRef.current = fresh;
    setKeyMismatchWithServer(false);
    channelKeysRef.current.clear();
    onUserUpdated(updated.user);
    setKeyCacheTick((t) => t + 1);
  };

  const handleTypingSignal = (conversationId: number, isTyping: boolean) => {
    if (isTyping && currentUser.showTypingIndicator === false) {
      return;
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'typing', conversationId, isTyping }));
    }
  };

  const handleStartDirectChat = async (
    userId: number,
    initialMessage?: string,
  ): Promise<ConversationSummary | null> => {
    const data = await apiFetch<{ conversation: ConversationSummary }>(
      '/api/conversations/direct',
      {
        method: 'POST',
        body: JSON.stringify({ userId }),
      },
    );
    await refreshConversations();
    if (data.conversation) {
      setActiveConversationId(data.conversation.id);
      setActiveTab('messages');
      if (initialMessage?.trim()) {
        await handleSendMessage(data.conversation.id, initialMessage.trim());
      }
    }
    return data.conversation ?? null;
  };

  const handleMarkNotificationRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    );
  };

  const handleMarkAllNotificationsRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const openUserProfile = (identifier: string | number) => {
    setViewingProfileTarget(identifier);
    setActiveTab('profile');
    setMobileNavOpen(false);
  };

  const unreadMessagesTotal = conversations.reduce(
    (sum, c) => sum + (c.unreadCount || 0),
    0,
  );
  const unreadNotificationsTotal = notifications.filter((n) => !n.isRead).length;

  const coreNavItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'feed', label: t('nav.feed'), icon: Home },
    {
      id: 'messages',
      label: t('nav.messages'),
      icon: MessageSquare,
      count: unreadMessagesTotal,
    },
    { id: 'updates', label: t('nav.updates'), icon: CircleDot },
    { id: 'discover', label: t('nav.universe'), icon: Compass },
    { id: 'ai-studio', label: t('nav.aiStudio'), icon: Sparkles },
  ];

  const ecosystemQuickItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'live', label: t('nav.live'), icon: Radio },
    { id: 'memory', label: t('nav.memory'), icon: Brain },
    { id: 'communities', label: t('nav.circle'), icon: Layers },
    { id: 'creator', label: t('nav.creator'), icon: Wand2 },
    { id: 'deep-id', label: t('nav.deepId'), icon: QrCode },
    { id: 'maps', label: t('nav.maps'), icon: MapPin },
    { id: 'channels', label: t('nav.channels'), icon: Globe },
    { id: 'reels', label: t('nav.reels'), icon: Film },
    { id: 'calls', label: t('nav.calls'), icon: Phone },
    { id: 'contacts', label: t('nav.contacts'), icon: Users },
    {
      id: 'notifications',
      label: t('nav.notifications'),
      icon: Bell,
      count: unreadNotificationsTotal,
    },
    { id: 'spatial-lab', label: '3D Spatial Lab', icon: Box },
    { id: 'profile', label: t('nav.profile'), icon: User },
    { id: 'security', label: t('nav.security'), icon: Settings },
    ...(currentUser.role === 'admin'
      ? [{ id: 'admin' as const, label: t('nav.admin'), icon: ShieldCheck }]
      : []),
  ];

  const allNavItems = [...coreNavItems, ...ecosystemQuickItems];
  const activeNavMeta = allNavItems.find((item) => item.id === activeTab) || coreNavItems[0];

  const sidebarSections: Array<{ title: string; ids: WorkspaceTab[] }> = [
    {
      title: 'Connect',
      ids: ['feed', 'messages', 'updates', 'calls', 'contacts'],
    },
    {
      title: 'Social & Media',
      ids: ['channels', 'communities', 'reels', 'discover', 'live', 'creator'],
    },
    {
      title: 'Intelligence & Spatial',
      ids: ['ai-studio', 'maps', 'memory', 'spatial-lab'],
    },
    {
      title: 'Identity & Controls',
      ids: [
        'deep-id',
        'notifications',
        'profile',
        'security',
        ...(currentUser.role === 'admin' ? (['admin'] as WorkspaceTab[]) : []),
      ],
    },
  ];

  const topQuickTabs: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'feed', label: t('nav.feed') },
    { id: 'messages', label: t('nav.messages') },
    { id: 'channels', label: t('nav.channels') },
    { id: 'reels', label: t('nav.reels') },
    { id: 'ai-studio', label: t('nav.aiStudio') },
    { id: 'maps', label: t('nav.maps') },
  ];

  const selectTab = (tab: WorkspaceTab) => {
    if (tab === 'profile') {
      setViewingProfileTarget(currentUser.id);
    }
    setActiveTab(tab);
    setMobileNavOpen(false);
    setHubDrawerOpen(false);
    if (tab === 'contacts') void refreshDirectory();
    if (tab === 'notifications') void refreshNotifications();
  };

  const handleCreateAction = (kind: CreateActionKind) => {
    const token = Date.now();
    switch (kind) {
      case 'post':
        setFeedCreateIntent({ kind: 'post', token });
        selectTab('feed');
        break;
      case 'story':
        setFeedCreateIntent({ kind: 'story', token });
        selectTab('feed');
        break;
      case 'reel':
        setReelCreateToken((n) => n + 1);
        selectTab('reels');
        break;
      case 'group':
        setChatCreateIntent({ kind: 'group', token });
        selectTab('messages');
        break;
      case 'community':
        setCommunityCreateToken((n) => n + 1);
        selectTab('communities');
        break;
      case 'channel':
        setChannelCreateToken((n) => n + 1);
        selectTab('channels');
        break;
      case 'poll':
        setChatCreateIntent({ kind: 'poll', token });
        selectTab('messages');
        break;
      case 'event':
        setLiveCreateIntent({ kind: 'event', token });
        selectTab('live');
        break;
      case 'live':
        setLiveCreateIntent({ kind: 'live', token });
        selectTab('live');
        break;
    }
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    selectTab('discover');
  };

  return (
    <div className="h-screen flex flex-col bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] overflow-hidden">
      {/* Unverified email notice bar */}
      {!currentUser.emailVerified && (
        <div className="bg-[#111318] dark:bg-[#18181D] text-[#F4F4F5] px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] shrink-0">
          <span>
            Verify your email address (<strong>{currentUser.email}</strong>) to protect your Deep Connect account.
          </span>
          <button
            type="button"
            onClick={() => selectTab('security')}
            className="font-semibold text-[#818CF8] hover:text-white underline cursor-pointer"
          >
            Verify now
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* DESKTOP ARCHITECTURAL LABELED SIDEBAR (EXPANDED BY DEFAULT WITH VISIBLE NAMES) */}
        <aside
          aria-label="Primary Workspace Navigation"
          className={`hidden md:flex flex-col bg-[#FFFFFF] dark:bg-[#111115] border-r border-[#DFDDD5] dark:border-[#27272A] shrink-0 z-20 transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[72px]' : 'w-60'
          }`}
        >
          {/* Sidebar Top Brand & Collapse Toggle */}
          <div
            className={`h-14 border-b border-[#DFDDD5] dark:border-[#27272A] flex items-center shrink-0 ${
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            <button
              type="button"
              onClick={() => selectTab('feed')}
              title="Deep Connect Home"
              className="rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4338CA] cursor-pointer"
            >
              <BrandLogo
                variant={theme === 'dark' ? 'light' : 'dark'}
                size="sm"
                showWordmark={!sidebarCollapsed}
              />
            </button>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] hover:text-[#111318] dark:hover:text-white transition-colors cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
          </div>

          {sidebarCollapsed && (
            <div className="pt-2 px-2 flex justify-center shrink-0">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                title="Expand sidebar with names"
                aria-label="Expand sidebar"
                className="w-10 h-9 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] hover:text-[#111318] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Primary Create (+) Action Button */}
          <div className="px-2.5 pt-3 pb-1 shrink-0">
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              title="Create Post, Story, Reel, Group, Community, Channel, Poll, Event, or Go Live"
              className={`w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#7C3AED] hover:opacity-95 text-white font-semibold text-xs shadow-sm transition-opacity cursor-pointer ${
                sidebarCollapsed ? 'h-10 px-0' : 'h-10 px-3'
              }`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>Create</span>}
            </button>
          </div>

          {/* Grouped Navigation Links with Clear Names */}
          <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4">
            {sidebarSections.map((section) => {
              const items = section.ids
                .map((id) => allNavItems.find((i) => i.id === id))
                .filter((i): i is NonNullable<typeof i> => Boolean(i));
              if (items.length === 0) return null;
              return (
                <div key={section.title} className="space-y-0.5">
                  {!sidebarCollapsed && (
                    <p className="px-2.5 pb-1 text-[11px] font-semibold text-[#525763] dark:text-[#71717A]">
                      {section.title}
                    </p>
                  )}
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        title={item.label}
                        aria-label={item.label}
                        className={`relative w-full flex items-center rounded-xl text-[13px] font-medium transition-all duration-150 cursor-pointer ${
                          sidebarCollapsed
                            ? 'justify-center h-10 px-0'
                            : 'justify-between gap-2.5 px-3 py-2'
                        } ${
                          active
                            ? 'bg-gradient-to-r from-[#2563EB] to-[#7C3AED] text-white font-semibold shadow-xs'
                            : 'text-[#525763] dark:text-[#A1A1AA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] hover:text-[#111318] dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          {!sidebarCollapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </span>
                        {item.count && item.count > 0 ? (
                          sidebarCollapsed ? (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2563EB] dark:bg-[#7C3AED] text-white font-mono text-[10px] font-semibold tabular-nums flex items-center justify-center ring-2 ring-white dark:ring-[#111115]">
                              {item.count > 99 ? '99+' : item.count}
                            </span>
                          ) : (
                            <span
                              className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                                active
                                  ? 'text-white/95'
                                  : 'text-[#2563EB] dark:text-[#818CF8]'
                              }`}
                            >
                              {item.count}
                            </span>
                          )
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          {/* Bottom User Profile Bar */}
          <div className="p-2.5 border-t border-[#DFDDD5] dark:border-[#27272A] shrink-0">
            <button
              type="button"
              onClick={() => openUserProfile(currentUser.id)}
              title={`${currentUser.displayName} (@${currentUser.username})`}
              className={`w-full rounded-xl hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer flex items-center ${
                sidebarCollapsed ? 'justify-center p-1.5' : 'gap-2.5 px-2.5 py-2 text-left'
              }`}
            >
              <UserAvatar
                name={currentUser.displayName}
                avatarUrl={currentUser.avatarUrl}
                size="sm"
                presence={currentUser.presenceStatus}
                showPresence
              />
              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#111318] dark:text-white truncate">
                    {currentUser.displayName}
                  </p>
                  <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] truncate">
                    @{currentUser.username}
                  </p>
                </div>
              )}
            </button>
          </div>
        </aside>

        {/* MAIN STUDIO COLUMN: TOP COMMAND BAR + FRAMED WORKSPACE VIEWPORT */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Desktop Contextual Top Command Bar */}
          <header className="hidden md:flex h-14 px-5 bg-[#F4F3EF] dark:bg-[#09090B] border-b border-[#DFDDD5] dark:border-[#27272A] items-center justify-between gap-3 shrink-0">
            {/* Left: Breadcrumb & Quick Mode Tabs */}
            <div className="flex items-center gap-4 min-w-0">
              <div className="flex items-center gap-2 text-sm whitespace-nowrap shrink-0">
                <span className="font-display font-bold text-[#111318] dark:text-white">
                  Deep Connect
                </span>
                <span className="text-[#525763] dark:text-[#52525B]" aria-hidden="true">/</span>
                <span className="font-semibold text-[#2563EB] dark:text-[#818CF8]">
                  {activeNavMeta.label}
                </span>
              </div>

              <div className="hidden 2xl:flex items-center gap-1 p-1 rounded-lg bg-[#EAE8E1] dark:bg-[#18181D] border border-[#DFDDD5]/80 dark:border-[#27272A]">
                {topQuickTabs.map((qt) => {
                  const isActive = activeTab === qt.id;
                  return (
                    <button
                      key={qt.id}
                      type="button"
                      onClick={() => selectTab(qt.id)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#FFFFFF] dark:bg-[#27272A] text-[#2563EB] dark:text-white shadow-2xs'
                          : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                      }`}
                    >
                      {qt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Center: Interactive Global Search Bar */}
            <form
              onSubmit={handleGlobalSearchSubmit}
              className="flex-1 max-w-md relative hidden lg:block"
            >
              <Search className="w-3.5 h-3.5 text-[#525763] dark:text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search people, posts, #hashtags, communities..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-xs text-[#111318] dark:text-white placeholder:text-[#525763] dark:placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#6366F1]"
              />
            </form>

            {/* Right: More Services + Spotify + Notifications + Theme + Profile + Utilities */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setHubDrawerOpen(true)}
                title="Open More Services (Cmd+K)"
                className="flex items-center gap-2 h-9 px-3 rounded-lg bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] hover:border-[#2563EB]/60 dark:hover:border-[#6366F1]/60 text-xs font-semibold text-[#111318] dark:text-[#F4F4F5] transition-colors cursor-pointer"
              >
                <Grid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#818CF8] shrink-0" />
                <span className="whitespace-nowrap">Services</span>
                <span className="hidden xl:inline-flex items-center gap-0.5 font-mono text-[10px] text-[#71717A] pl-2 border-l border-[#DFDDD5] dark:border-[#27272A]">
                  <Command className="w-2.5 h-2.5" />K
                </span>
              </button>

              <button
                type="button"
                onClick={() => openMusicBrowser()}
                title="Browse Spotify playlists & tracks"
                className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                  musicPlaying
                    ? 'bg-[#111318] dark:bg-[#18181D] border-[#1DB954] text-white'
                    : 'bg-[#FFFFFF] dark:bg-[#111115] border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-[#E4E4E7] hover:border-[#1DB954]'
                }`}
              >
                <Music2 className={`w-3.5 h-3.5 ${musicPlaying ? 'text-[#1DB954]' : 'text-[#0D9488]'}`} />
                <span className="max-w-[100px] truncate hidden xl:inline">
                  {musicPlaying && currentTrack ? currentTrack.title : 'Spotify'}
                </span>
              </button>

              {voiceNavSupported && (
                <button
                  type="button"
                  onClick={toggleVoiceNav}
                  title={voiceNavListening ? 'Stop Voice Navigation' : 'Start Voice Navigation'}
                  className={`h-9 w-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                    voiceNavListening
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-[#FFFFFF] dark:bg-[#111115] border-[#DFDDD5] dark:border-[#27272A] text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  {voiceNavListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => selectTab('notifications')}
                title={t('nav.notifications')}
                className={`relative h-9 w-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  activeTab === 'notifications'
                    ? 'bg-gradient-to-r from-[#2563EB] to-[#7C3AED] border-transparent text-white'
                    : 'bg-[#FFFFFF] dark:bg-[#111115] border-[#DFDDD5] dark:border-[#27272A] text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsTotal > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#2563EB] dark:bg-[#7C3AED] text-white font-mono text-[10px] font-semibold tabular-nums flex items-center justify-center">
                    {unreadNotificationsTotal > 9 ? '9+' : unreadNotificationsTotal}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Switch to Porcelain Light Mode' : 'Switch to Obsidian Dark Mode'}
                className="h-9 w-9 rounded-lg bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => openUserProfile(currentUser.id)}
                title={`${currentUser.displayName} (@${currentUser.username})`}
                className="rounded-full ring-2 ring-transparent hover:ring-[#2563EB] dark:hover:ring-[#7C3AED] transition-all cursor-pointer"
              >
                <UserAvatar
                  name={currentUser.displayName}
                  avatarUrl={currentUser.avatarUrl}
                  size="sm"
                />
              </button>

              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="h-9 w-9 rounded-lg bg-[#FFFFFF] dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] text-[#525763] dark:text-[#A1A1AA] hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Mobile Header: Deep Connect Logo, Search, Services, Theme & Notifications */}
          <header className="md:hidden h-14 px-3 bg-[#FFFFFF] dark:bg-[#111115] text-[#111318] dark:text-white flex items-center justify-between gap-2 border-b border-[#DFDDD5] dark:border-[#27272A] shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="p-2 -ml-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                aria-label="Open navigation"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => selectTab('feed')}
                className="flex items-center min-w-0 cursor-pointer"
              >
                <BrandLogo
                  variant={theme === 'dark' ? 'light' : 'dark'}
                  size="sm"
                  showWordmark
                />
              </button>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => selectTab('discover')}
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                aria-label="Search & Explore"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setHubDrawerOpen(true)}
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#2563EB] dark:text-[#818CF8] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                aria-label="More Services"
              >
                <Grid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => selectTab('notifications')}
                className="relative p-2 -mr-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadNotificationsTotal > 0 && (
                  <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-[#2563EB] dark:bg-[#7C3AED]" />
                )}
              </button>
            </div>
          </header>

          {/* Mobile Slide-Over Navigation Drawer */}
          <AnimatePresence>
            {mobileNavOpen && (
              <motion.div
                key="mobile-nav-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.18 }}
                className="fixed inset-0 z-50 md:hidden flex"
              >
                <motion.div
                  initial={{ x: prefersReducedMotion ? 0 : '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: prefersReducedMotion ? 0 : '-100%' }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08 }
                      : { type: 'spring', stiffness: 360, damping: 34 }
                  }
                  className="w-72 bg-[#FFFFFF] dark:bg-[#111115] text-[#111318] dark:text-[#F4F4F5] border-r border-[#DFDDD5] dark:border-[#27272A] flex flex-col p-4 space-y-4"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-[#DFDDD5] dark:border-[#27272A]">
                    <BrandLogo variant={theme === 'dark' ? 'light' : 'dark'} size="sm" />
                    <button
                      type="button"
                      onClick={() => setMobileNavOpen(false)}
                      className="p-2 rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                      aria-label="Close navigation"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <nav className="flex-1 space-y-1 overflow-y-auto">
                    {allNavItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectTab(item.id)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#0866FF] text-white dark:bg-[#6428E8]'
                              : 'text-[#525763] dark:text-[#A1A1AA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] hover:text-[#111318] dark:hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="w-4 h-4" />
                            {item.label}
                          </span>
                          {item.count && item.count > 0 ? (
                            <span className="font-mono text-xs tabular-nums">
                              {item.count}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </nav>
                  <div className="pt-3 border-t border-[#DFDDD5] dark:border-[#27272A] space-y-2">
                    <div className="px-2 py-1.5 flex items-center justify-between text-xs text-[#525763] dark:text-[#A1A1AA]">
                      <span className="truncate font-semibold text-[#111318] dark:text-white">
                        {currentUser.displayName}
                      </span>
                      <span className="font-mono uppercase">{uiLanguage}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileNavOpen(false);
                        onVisitPublicPage('landing');
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-medium text-[#525763] dark:text-[#A1A1AA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] rounded-lg cursor-pointer"
                    >
                      Deep Connect Website
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                </motion.div>
                <div
                  className="flex-1 bg-black/50 backdrop-blur-xs"
                  onClick={() => setMobileNavOpen(false)}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Framed Architectural Main Viewport with Per-Tab Error Boundary */}
          <div className="flex-1 min-h-0 md:p-2.5 overflow-hidden flex flex-col">
            <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-[#FFFFFF] dark:bg-[#111115] md:rounded-2xl md:border md:border-[#DFDDD5] md:dark:border-[#27272A]">
              <TabErrorBoundary
                sectionName={activeNavMeta.label}
                resetKey={activeTab}
                onReturnHome={() => selectTab('feed')}
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
                    transition={{
                      duration: prefersReducedMotion ? 0.08 : 0.2,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="h-full"
                  >
                {activeTab === 'feed' && (
                  <SocialFeedView
                    user={currentUser}
                    initialHashtag={feedHashtag}
                    onClearHashtag={() => setFeedHashtag(null)}
                    onOpenProfile={openUserProfile}
                    onStartDirectChat={async (targetUserId, initialMsg) => {
                      await handleStartDirectChat(targetUserId, initialMsg);
                    }}
                    onJoinedCommunity={(conv) => {
                      void refreshConversations();
                      setActiveConversationId(conv.id);
                      setActiveTab('messages');
                    }}
                    onOpenExplore={() => selectTab('discover')}
                    createActionIntent={feedCreateIntent}
                  />
                )}

                {activeTab === 'updates' && (
                  <UpdatesView
                    currentUser={currentUser}
                    onStartDirectChat={async (targetUserId, initialMsg) => {
                      await handleStartDirectChat(targetUserId, initialMsg);
                    }}
                    onOpenChannels={() => setActiveTab('channels')}
                    onOpenProfile={openUserProfile}
                  />
                )}

                {activeTab === 'channels' && (
                  <ChannelsView autoOpenCreateToken={channelCreateToken} />
                )}

                {activeTab === 'communities' && (
                  <CommunitiesView
                    currentUser={currentUser}
                    autoOpenCreateToken={communityCreateToken}
                    onOpenGroupChat={(convId) => {
                      void refreshConversations();
                      setActiveConversationId(convId);
                      setActiveTab('messages');
                    }}
                  />
                )}

                {activeTab === 'reels' && (
                  <ReelsView
                    user={currentUser}
                    onOpenProfile={openUserProfile}
                    autoOpenUploadToken={reelCreateToken}
                  />
                )}

                {activeTab === 'discover' && (
                  <DiscoverView
                    initialSearchQuery={globalSearch}
                    onOpenProfile={openUserProfile}
                    onSelectHashtag={(tag) => {
                      setFeedHashtag(tag);
                      setActiveTab('feed');
                    }}
                    onJoinedCommunity={(conv) => {
                      void refreshConversations();
                      setActiveConversationId(conv.id);
                      setActiveTab('messages');
                    }}
                    onOpenChannels={() => selectTab('channels')}
                    onOpenReels={() => selectTab('reels')}
                    onOpenLive={() => selectTab('live')}
                  />
                )}

                {activeTab === 'memory' && (
                  <DeepMemoryView
                    onOpenConversation={(convId) => {
                      setActiveConversationId(convId);
                      setActiveTab('messages');
                    }}
                  />
                )}

                {activeTab === 'live' && (
                  <DeepLiveView
                    currentUser={currentUser}
                    wsRef={wsRef}
                    incomingCaptions={liveCaptions}
                    roomRefreshTick={liveRoomRefreshTick}
                    onClearCaptions={() => setLiveCaptions([])}
                    createActionIntent={liveCreateIntent}
                  />
                )}

                {activeTab === 'creator' && (
                  <DeepCreatorView onNavigateTab={selectTab} />
                )}

                {activeTab === 'deep-id' && (
                  <DeepIdView
                    currentUser={currentUser}
                    onUserUpdated={onUserUpdated}
                  />
                )}

                {activeTab === 'messages' && (
                  <MessagesView
                    currentUser={currentUser}
                    conversations={conversations}
                    activeConversationId={activeConversationId}
                    onSelectConversation={setActiveConversationId}
                    messages={
                      activeConversationId
                        ? messagesByConv[activeConversationId] ?? []
                        : []
                    }
                    loadingMessages={loadingMessages}
                    typingUserIds={
                      activeConversationId
                        ? typingByConv[activeConversationId] ?? []
                        : []
                    }
                    onSendMessage={handleSendMessage}
                    onEditMessage={handleEditMessage}
                    onDeleteMessage={handleDeleteMessage}
                    onTypingSignal={handleTypingSignal}
                    onRefreshConversations={refreshConversations}
                    onRefreshMessages={loadMessagesForConversation}
                    directoryUsers={directoryUsers}
                    onOpenContacts={() => selectTab('contacts')}
                    onOpenChannels={() => selectTab('channels')}
                    onOpenLinkedDevices={() => selectTab('security')}
                    createActionIntent={chatCreateIntent}
                    onOpenProfile={openUserProfile}
                    onStartCall={(params) => void handleStartCall(params)}
                    e2eeReady={Boolean(identityKeys)}
                    myKeyFingerprint={
                      identityKeys?.fingerprint ?? currentUser.e2eeKeyFingerprint ?? null
                    }
                    getChannelKey={getCachedChannelKey}
                    onRotateChannelKey={handleRotateChannelKey}
                    onSyncChannelKeys={async (convId) => {
                      await ensureChannelKeysSynced(convId);
                    }}
                    decryptedPreviews={decryptedPreviews}
                  />
                )}

                {activeTab === 'calls' && (
                  <CallsView
                    user={currentUser}
                    conversations={conversations}
                    onStartCall={(params) => void handleStartCall(params)}
                  />
                )}

                {activeTab === 'ai-studio' && (
                  <AIStudioView
                    onOpenOnMap={(payload) => {
                      setMapFocusPayload(payload);
                      setActiveTab('maps');
                    }}
                  />
                )}

                {activeTab === 'maps' && <MapsExplorerView focusPayload={mapFocusPayload} />}

                {activeTab === 'spatial-lab' && (
                  <SpatialLabView playerName={currentUser.displayName} />
                )}

                {activeTab === 'contacts' && (
                  <ContactsView
                    users={directoryUsers}
                    loading={loadingDirectory}
                    onSearch={(q) => void refreshDirectory(q)}
                    onStartDirectChat={(uid) => handleStartDirectChat(uid)}
                    onRefreshDirectory={() => refreshDirectory()}
                    onOpenProfile={openUserProfile}
                    onStartCall={(params) => void handleStartCall(params)}
                  />
                )}

                {activeTab === 'notifications' && (
                  <NotificationsView
                    currentUser={currentUser}
                    notifications={notifications}
                    mutedConversations={conversations.filter((c) => c.isMuted)}
                    onUnmuteConversation={async (convId) => {
                      await apiFetch(`/api/conversations/${convId}/preferences`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isMuted: false }),
                      });
                      setConversations((prev) =>
                        prev.map((c) => (c.id === convId ? { ...c, isMuted: false } : c)),
                      );
                    }}
                    onMarkRead={handleMarkNotificationRead}
                    onMarkAllRead={handleMarkAllNotificationsRead}
                    onOpenConversation={(convId) => {
                      setActiveConversationId(convId);
                      setActiveTab('messages');
                    }}
                    onUserUpdated={onUserUpdated}
                  />
                )}

                {activeTab === 'profile' && (
                  <UserProfileView
                    currentUser={currentUser}
                    targetIdentifier={viewingProfileTarget}
                    onStartDirectChat={async (uid) => {
                      await handleStartDirectChat(uid);
                    }}
                    onStartCall={(params) => void handleStartCall(params)}
                    onOpenSettings={() => setActiveTab('security')}
                    onBackToMyProfile={
                      viewingProfileTarget !== currentUser.id
                        ? () => setViewingProfileTarget(currentUser.id)
                        : undefined
                    }
                  />
                )}

                {activeTab === 'security' && (
                  <ProfileSecurityView
                    mode="profile"
                    currentUser={currentUser}
                    theme={theme}
                    onToggleTheme={onToggleTheme}
                    verificationCodePreview={verificationCodePreview}
                    onUserUpdated={onUserUpdated}
                    onVerificationCodeIssued={onVerificationCodeIssued}
                    onAccountDeleted={() => void onSignOut()}
                    onVisitPublicPage={onVisitPublicPage}
                    myKeyFingerprint={
                      identityKeys?.fingerprint ?? currentUser.e2eeKeyFingerprint ?? null
                    }
                    keyMismatchWithServer={keyMismatchWithServer}
                    onSaveKeyBackup={handleSaveKeyBackup}
                    onRestoreKeyBackup={handleRestoreKeyBackup}
                    onRegenerateIdentityKey={handleRegenerateIdentityKey}
                  />
                )}

                {activeTab === 'admin' && (
                  <AdminDashboardView currentUser={currentUser} />
                )}
                  </motion.div>
                </AnimatePresence>
              </TabErrorBoundary>
            </main>
          </div>

          {/* Mobile Bottom Navigation Bar: 1. Home | 2. Chats | 3. Create (+) | 4. Explore | 5. Profile */}
          <nav
            aria-label="Primary Mobile Navigation"
            className="md:hidden h-16 px-2 bg-[#FFFFFF]/95 dark:bg-[#111115]/95 backdrop-blur-md border-t border-[#DFDDD5] dark:border-[#27272A] grid grid-cols-5 items-center shrink-0"
          >
            {/* 1. Home */}
            <button
              type="button"
              onClick={() => selectTab('feed')}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                activeTab === 'feed'
                  ? 'text-[#0866FF] dark:text-[#60A5FA]'
                  : 'text-[#525763] dark:text-[#A1A1AA]'
              }`}
            >
              {activeTab === 'feed' && (
                <motion.span
                  layoutId="mobile-bottom-nav-indicator"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08 }
                      : { type: 'spring', stiffness: 450, damping: 34 }
                  }
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8]"
                />
              )}
              <Home className="w-5 h-5" />
              <span>Home</span>
            </button>

            {/* 2. Chats */}
            <button
              type="button"
              onClick={() => selectTab('messages')}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                activeTab === 'messages'
                  ? 'text-[#0866FF] dark:text-[#60A5FA]'
                  : 'text-[#525763] dark:text-[#A1A1AA]'
              }`}
            >
              {activeTab === 'messages' && (
                <motion.span
                  layoutId="mobile-bottom-nav-indicator"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08 }
                      : { type: 'spring', stiffness: 450, damping: 34 }
                  }
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8]"
                />
              )}
              <MessageSquare className="w-5 h-5" />
              <span>Chats</span>
              {unreadMessagesTotal > 0 && (
                <span className="absolute top-1.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-[#0866FF] dark:bg-[#6428E8] text-white font-mono text-[9px] font-bold flex items-center justify-center">
                  {unreadMessagesTotal > 9 ? '9+' : unreadMessagesTotal}
                </span>
              )}
            </button>

            {/* 3. Create (+) */}
            <div className="flex items-center justify-center">
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.05 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                onClick={() => setCreateModalOpen(true)}
                aria-label="Create new content"
                className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0866FF] to-[#6428E8] text-white shadow-md shadow-[#0866FF]/25 flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-5 h-5" />
              </motion.button>
            </div>

            {/* 4. Explore */}
            <button
              type="button"
              onClick={() => selectTab('discover')}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                activeTab === 'discover'
                  ? 'text-[#0866FF] dark:text-[#60A5FA]'
                  : 'text-[#525763] dark:text-[#A1A1AA]'
              }`}
            >
              {activeTab === 'discover' && (
                <motion.span
                  layoutId="mobile-bottom-nav-indicator"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08 }
                      : { type: 'spring', stiffness: 450, damping: 34 }
                  }
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8]"
                />
              )}
              <Compass className="w-5 h-5" />
              <span>Explore</span>
            </button>

            {/* 5. Profile */}
            <button
              type="button"
              onClick={() => openUserProfile(currentUser.id)}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                activeTab === 'profile'
                  ? 'text-[#0866FF] dark:text-[#60A5FA]'
                  : 'text-[#525763] dark:text-[#A1A1AA]'
              }`}
            >
              {activeTab === 'profile' && (
                <motion.span
                  layoutId="mobile-bottom-nav-indicator"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08 }
                      : { type: 'spring', stiffness: 450, damping: 34 }
                  }
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8]"
                />
              )}
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.displayName}
                  className={`w-5 h-5 rounded-full object-cover ring-1 ${
                    activeTab === 'profile'
                      ? 'ring-[#0866FF] dark:ring-[#60A5FA]'
                      : 'ring-[#DFDDD5] dark:ring-[#27272A]'
                  }`}
                />
              ) : (
                <User className="w-5 h-5" />
              )}
              <span>Profile</span>
            </button>
          </nav>
        </div>
      </div>

      {/* Create (+) Action Sheet / Modal */}
      <CreateActionModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSelectAction={handleCreateAction}
      />

      {/* More Services Launcher Drawer (All 11 Deep Services + Deep Translate + Accessibility) */}
      <EcosystemHubDrawer
        open={hubDrawerOpen}
        onClose={() => setHubDrawerOpen(false)}
        activeTab={activeTab}
        currentUser={currentUser}
        unreadNotifications={unreadNotificationsTotal}
        onSelectTab={selectTab}
      />

      {/* Live WebRTC Voice & Video Call Overlay */}
      {activeCall && (
        <CallOverlay
          session={activeCall}
          localStream={localStream}
          remoteStream={remoteStream}
          micMuted={micMuted}
          cameraOff={cameraOff}
          screenSharing={screenSharing}
          callError={callError}
          connectionState={callConnectionState}
          hasTurnRelay={hasTurnRelay}
          incomingCaptions={callCaptions}
          currentUserName={currentUser.displayName}
          onEmitCaption={(text, lang) => {
            sendWsSignal({
              type: 'call:caption',
              targetUserId: activeCall.peerUserId > 0 ? activeCall.peerUserId : undefined,
              conversationId: activeCall.conversationId ?? undefined,
              callId: activeCall.callId,
              text,
              lang,
            });
          }}
          onAccept={() => void handleAcceptCall()}
          onDecline={handleDeclineCall}
          onEnd={() => {
            setCallCaptions([]);
            handleEndCall();
          }}
          onToggleMic={handleToggleMic}
          onToggleCamera={handleToggleCamera}
          onSwitchCamera={() => void handleSwitchCamera()}
          onToggleScreenShare={() => void handleToggleScreenShare()}
          onBlockAndReportCaller={() => void handleBlockAndReportCaller()}
        />
      )}
      {/* Persistent Floating Bottom Background Music Player Bar & Spotify Browser Modal */}
      <FloatingMusicPlayerBar />
      <SpotifyPickerModal />
    </div>
  );
};
