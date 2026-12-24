import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Archive,
  ArrowLeft,
  Ban,
  BarChart3,
  BellOff,
  Bold,
  BookmarkPlus,
  Camera,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  Download,
  Edit3,
  Film,
  Filter,
  Flag,
  Forward,
  Globe,
  Image as ImageIcon,
  Info,
  Italic,
  KeyRound,
  Languages,
  List,
  ListOrdered,
  Lock,
  MapPin,
  MessageSquarePlus,
  Mic,
  MonitorSmartphone,
  Music2,
  Palette,
  Paperclip,
  Phone,
  Pin,
  Plus,
  Radio,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Square,
  Star,
  Trash2,
  Underline,
  Unlock,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { UserAvatar } from '../BrandLogo.tsx';
import { AttachmentView } from './AttachmentView.tsx';
import {
  AIMessagingHelperBar,
  ChatLockModal,
  ContactShareModal,
  MediaGalleryModal,
  PollCreatorModal,
  StarredMessagesModal,
} from './chat/ChatExtrasPanels.tsx';
import {
  AttachmentPopupMenu,
  CameraCaptureModal,
  ContactMessageCard,
  EnhancedLocationModal,
  EventShareModal,
  LinkShareModal,
  LocationMessageCard,
  NoteShareModal,
  RichAttachmentCard,
  type AttachmentActionType,
  type LocationSharePayload,
} from './chat/ChatAttachmentSuite.tsx';
import {
  AnnouncementModal,
  ChecklistModal,
  DocumentScannerModal,
  FormattedMessageText,
  GifPickerModal,
  QrShareModal,
  ReminderModal,
  ScheduleMessageModal,
  StickerPickerModal,
  VideoNoteModal,
} from './chat/AdvancedAttachmentModals.tsx';
import {
  VoiceNoteRecorderBar,
  type StagedVoiceNote,
} from './chat/VoiceNoteRecorderBar.tsx';
import {
  VideoReplyModal,
  type VideoReplyPayload,
} from './chat/VideoReplyModal.tsx';
import { VideoReplyPreviewModal } from './chat/VideoReplyPreviewModal.tsx';
import { CHAT_WALLPAPERS, getWallpaperClass } from '../../lib/sounds.ts';
import {
  apiFetch,
  apiUpload,
  formatFileSize,
  formatRelativeTime,
} from '../../lib/api.ts';
import { TRANSLATE_LANGUAGES } from '../../lib/i18n.ts';
import { isSpeechRecognitionSupported, startBrowserSpeechRecognition } from '../../lib/speech.ts';
import { formatSpotifyAttachmentMessage } from '../../lib/spotify.ts';
import { useEcosystem } from '../../contexts/EcosystemContext.tsx';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';
import { SpotifyEmbedCard } from './SpotifyEmbedCard.tsx';
import type {
  ChatMessage,
  ConversationSummary,
  DirectoryUser,
  RichCardPayload,
  UserProfile,
} from '../../types/deepconnect.ts';

export interface SendMessageOptions {
  replyToMessageId?: number | null;
  forwardedFromId?: number | null;
  locationLat?: string | null;
  locationLng?: string | null;
  locationLabel?: string | null;
  isLiveLocation?: boolean;
  liveLocationDurationMin?: number;
  contactCardJson?: string | null;
  richCardJson?: string | null;
  onUploadProgress?: (pct: number) => void;
}

interface MessagesViewProps {
  currentUser: UserProfile;
  conversations: ConversationSummary[];
  activeConversationId: number | null;
  onSelectConversation: (id: number | null) => void;
  messages: ChatMessage[];
  loadingMessages: boolean;
  typingUserIds: number[];
  onSendMessage: (
    conversationId: number,
    body: string,
    file?: File | null,
    options?: SendMessageOptions,
  ) => Promise<void>;
  onEditMessage: (conversationId: number, messageId: number, newBody: string) => Promise<void>;
  onDeleteMessage: (messageId: number) => Promise<void>;
  onTypingSignal: (conversationId: number, isTyping: boolean) => void;
  onRefreshConversations: () => Promise<void>;
  onRefreshMessages?: (conversationId: number) => Promise<void>;
  directoryUsers: DirectoryUser[];
  onOpenContacts: () => void;
  onOpenChannels?: () => void;
  onOpenLinkedDevices?: () => void;
  createActionIntent?: { kind: 'group' | 'poll'; token: number } | null;
  onOpenProfile?: (userId: number) => void;
  onStartCall?: (params: {
    targetUser: { id: number; displayName: string; username: string; avatarUrl?: string };
    callType: 'voice' | 'video' | 'group';
    conversationId?: number | null;
  }) => void;
  e2eeReady: boolean;
  myKeyFingerprint: string | null;
  getChannelKey: (conversationId: number, keyVersion?: number | null) => CryptoKey | null;
  onRotateChannelKey: (conversationId: number) => Promise<void>;
  onSyncChannelKeys: (conversationId: number) => Promise<void>;
  decryptedPreviews: Record<number, string>;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉', '🎵', '😍', '👏', '💯'];

const COMMON_EMOJIS = [
  '😀', '😊', '🙌', '👍', '👏', '🤝', '🎉', '🚀',
  '💡', '✅', '📌', '📄', '📊', '🔥', '💬', '❤️',
  '🙏', '⚡', '📅', '🛠️', '✨', '👌', '😄', '🤔',
];

export const MessagesView: React.FC<MessagesViewProps> = ({
  currentUser,
  conversations,
  activeConversationId,
  onSelectConversation,
  messages,
  loadingMessages,
  typingUserIds,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onTypingSignal,
  onRefreshConversations,
  onRefreshMessages,
  directoryUsers,
  onOpenContacts,
  onOpenChannels,
  onOpenLinkedDevices,
  createActionIntent,
  onOpenProfile,
  onStartCall,
  e2eeReady,
  myKeyFingerprint,
  getChannelKey,
  onRotateChannelKey,
  onSyncChannelKeys,
  decryptedPreviews,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'unread' | 'direct' | 'group' | 'archived'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [showAiBar, setShowAiBar] = useState(false);

  // WhatsApp Modern Modals & Selection State
  const [showPollModal, setShowPollModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [showStarredModal, setShowStarredModal] = useState(false);
  const [showMediaGallery, setShowMediaGallery] = useState(false);
  const [lockModalMode, setLockModalMode] = useState<'lock' | 'unlock' | 'remove' | null>(null);
  const [unlockedConvIds, setUnlockedConvIds] = useState<Set<number>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<number>>(new Set());
  const [reactingMsgId, setReactingMsgId] = useState<number | null>(null);
  const { preferredTranslateLanguage, speakText, uiLanguage, reducedMotion, userSettings } =
    useEcosystem();
  const osReducedMotion = Boolean(useReducedMotion());
  const disableChatMotion =
    osReducedMotion || reducedMotion || userSettings.animationPreference === 'reduced';
  const subtleChatMotion = !disableChatMotion && userSettings.animationPreference === 'subtle';
  const { openMusicBrowser } = useMusicPlayer();
  const [chatTranslateLang, setChatTranslateLang] = useState<string>(
    preferredTranslateLanguage || 'te',
  );
  const [dictating, setDictating] = useState(false);
  const dictateStopRef = useRef<(() => void) | null>(null);
  const [translatedByMsgId, setTranslatedByMsgId] = useState<Record<number, string>>({});
  const [translatingMsgId, setTranslatingMsgId] = useState<number | null>(null);
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);
  const groupAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const draftSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (preferredTranslateLanguage) {
      setChatTranslateLang(preferredTranslateLanguage);
    }
  }, [preferredTranslateLanguage]);

  useEffect(() => {
    return () => {
      dictateStopRef.current?.();
      dictateStopRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!createActionIntent) return;
    if (createActionIntent.kind === 'group') {
      setShowCreateGroup(true);
    } else if (createActionIntent.kind === 'poll') {
      if (activeConversationId) {
        setShowPollModal(true);
      } else if (conversations.length > 0) {
        onSelectConversation(conversations[0].id);
        setShowPollModal(true);
      } else {
        setToastNotice('Select or start a chat first to create a live poll.');
      }
    }
  }, [createActionIntent?.token]);

  // Reply, Edit, Forward, Voice Note, Attachment Suite states
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [liveVoiceLevels, setLiveVoiceLevels] = useState<number[]>([]);
  const [stagedVoiceNote, setStagedVoiceNote] = useState<StagedVoiceNote | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locationInitialMode, setLocationInitialMode] = useState<'static' | 'live'>('static');
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [showGifModal, setShowGifModal] = useState(false);
  const [showStickerModal, setShowStickerModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showVideoNoteModal, setShowVideoNoteModal] = useState(false);
  const [videoReplyTarget, setVideoReplyTarget] = useState<ChatMessage | null>(null);
  const [pendingVideoPreview, setPendingVideoPreview] = useState<{
    target: ChatMessage;
    payload: VideoReplyPayload;
  } | null>(null);
  const [stagedVideoReply, setStagedVideoReply] = useState<{
    target: ChatMessage;
    payload: VideoReplyPayload;
    previewUrl: string;
  } | null>(null);
  const [showChecklistModal, setShowChecklistModal] = useState(false);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [showAnnouncementModal, setShowAnnouncementModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Right-click / Long-press message context menu & natural-language AI search
  const [contextMenu, setContextMenu] = useState<{
    msg: ChatMessage;
    x: number;
    y: number;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [semanticSearchMode, setSemanticSearchMode] = useState(false);
  const [semanticSearching, setSemanticSearching] = useState(false);
  const [semanticMatchedIds, setSemanticMatchedIds] = useState<number[] | null>(null);
  const [semanticSummary, setSemanticSummary] = useState<string | null>(null);
  const [searchFilterOnly, setSearchFilterOnly] = useState(false);
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);
  const messageNodeRefs = useRef<Map<number, HTMLElement>>(new Map());

  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [lastFailedSend, setLastFailedSend] = useState<{ body: string; file: File | null } | null>(
    null,
  );
  const [closingPollId, setClosingPollId] = useState<number | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [contextMenu]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceAudioCtxRef = useRef<AudioContext | null>(null);
  const voiceRafRef = useRef<number | null>(null);
  const voicePeaksRef = useRef<number[]>([]);
  const recordStartMsRef = useRef<number>(0);
  const discardOnStopRef = useRef<boolean>(false);

  // Create Group modal
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [groupSubmitting, setGroupSubmitting] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // Edit Group state
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupDesc, setEditGroupDesc] = useState('');
  const [addMemberUserId, setAddMemberUserId] = useState<string>('');
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);
  const [rotatingKey, setRotatingKey] = useState(false);

  // Report modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Harassment or abusive behavior');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const showToast = (msg: string) => {
    setToastNotice(msg);
    window.setTimeout(() => setToastNotice((cur) => (cur === msg ? null : cur)), 2600);
  };

  useEffect(() => {
    if (activeConversation && activeConversation.type === 'group') {
      setEditGroupName(activeConversation.name || '');
      setEditGroupDesc(activeConversation.description || '');
    }
    setDrawerNotice(null);
    setSendError(null);
    setSelectMode(false);
    setSelectedMsgIds(new Set());
    setInChatSearchOpen(false);
    setInChatSearchQuery('');
    setShowAttachMenu(false);
    setShowEmojiPicker(false);
    setLastFailedSend(null);
    setUploadProgress(null);
    setDraft(activeConversation?.draftText || '');
  }, [activeConversation?.id, activeConversation?.name, activeConversation?.description]);

  // Auto-expand multi-line composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [draft, activeConversationId]);

  // Manage object URL preview for selected image attachments
  useEffect(() => {
    if (!selectedFile || !selectedFile.type.startsWith('image/')) {
      setFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConversationId]);

  const getConversationMeta = (conv: ConversationSummary) => {
    if (conv.type === 'group') {
      return {
        title: conv.name || 'Untitled Group',
        subtitle: `${conv.members.length} members`,
        avatarUrl: conv.avatarUrl,
        presence: null as string | null,
        otherMember: null,
      };
    }
    const other =
      conv.members.find((m) => m.id !== currentUser.id) ?? conv.members[0] ?? null;
    return {
      title: other?.displayName || 'Direct Message',
      subtitle: other ? `@${other.username}` : '',
      avatarUrl: other?.avatarUrl || '',
      presence: other?.presenceStatus || 'offline',
      otherMember: other,
    };
  };

  const filteredConversations = useMemo(() => {
    return conversations.filter((conv) => {
      if (filterType === 'archived') {
        if (!conv.isArchived) return false;
      } else {
        if (conv.isArchived) return false;
        if (filterType === 'unread' && conv.unreadCount <= 0) return false;
        if (filterType === 'direct' && conv.type !== 'direct') return false;
        if (filterType === 'group' && conv.type !== 'group' && conv.type !== 'community') {
          return false;
        }
      }
      if (!searchQuery.trim()) return true;
      const meta = getConversationMeta(conv);
      const q = searchQuery.toLowerCase();
      return (
        meta.title.toLowerCase().includes(q) ||
        meta.subtitle.toLowerCase().includes(q) ||
        (conv.lastMessage?.body || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, filterType, searchQuery]);

  const handleToggleConvPref = async (
    conv: ConversationSummary,
    pref: 'isArchived' | 'isMuted' | 'isPinned',
  ) => {
    try {
      await apiFetch(`/api/conversations/${conv.id}/preferences`, {
        method: 'PATCH',
        body: JSON.stringify({ [pref]: !conv[pref] }),
      });
      await onRefreshConversations();
    } catch {
      // ignore
    }
  };

  const getMessagePlaintext = (msg: ChatMessage): string => {
    if (msg.deletedAt) return 'This message was deleted';
    if (msg.locationLabel) {
      return `${msg.isLiveLocation ? 'Live Location' : 'Location'}: ${msg.locationLabel}`;
    }
    if (msg.richCardJson) {
      try {
        const parsed = JSON.parse(msg.richCardJson) as RichCardPayload;
        if (parsed.kind === 'event') return `Event: ${parsed.title} (${parsed.date} ${parsed.time})`;
        if (parsed.kind === 'link') return `Link: ${parsed.title || parsed.url}`;
        if (parsed.kind === 'note') return `Note: ${parsed.title}`;
      } catch {
        // ignore parse errors
      }
    }
    if (msg.isEncrypted) return msg.decryptedBody || 'Encrypted message';
    return msg.body || msg.attachmentName || '';
  };

  const handleSelectValidatedFile = (
    file: File | null,
    category: 'media' | 'document' | 'audio' | 'camera' | 'any',
  ) => {
    if (!file) return;
    setSendError(null);
    setLastFailedSend(null);
    if (file.size > 25 * 1024 * 1024) {
      setSendError('Maximum file size is 25 MB. Please choose a smaller file.');
      return;
    }
    const mime = (file.type || '').toLowerCase();
    if (category === 'media' && !mime.startsWith('image/') && !mime.startsWith('video/')) {
      setSendError('Please select a supported photo (JPG, PNG, WebP, GIF) or video (MP4, WebM).');
      return;
    }
    if (category === 'audio' && !mime.startsWith('audio/')) {
      setSendError('Please select a supported audio file (MP3, WAV, M4A, OGG, AAC, FLAC).');
      return;
    }
    setSelectedFile(file);
    textareaRef.current?.focus();
  };

  const handleAttachmentAction = (action: AttachmentActionType) => {
    setSendError(null);
    setShowEmojiPicker(false);
    switch (action) {
      case 'camera':
        setShowCameraModal(true);
        break;
      case 'media':
        mediaInputRef.current?.click();
        break;
      case 'scanner':
        setShowScannerModal(true);
        break;
      case 'videonote':
        setShowVideoNoteModal(true);
        break;
      case 'document':
        docInputRef.current?.click();
        break;
      case 'gif':
        setShowGifModal(true);
        break;
      case 'sticker':
        setShowStickerModal(true);
        break;
      case 'qr':
        setShowQrModal(true);
        break;
      case 'contact':
        setShowContactModal(true);
        break;
      case 'location':
        setLocationInitialMode('static');
        setShowLocationModal(true);
        break;
      case 'livelocation':
        setLocationInitialMode('live');
        setShowLocationModal(true);
        break;
      case 'poll':
        setShowPollModal(true);
        break;
      case 'audio':
        audioInputRef.current?.click();
        break;
      case 'event':
        setShowEventModal(true);
        break;
      case 'checklist':
        setShowChecklistModal(true);
        break;
      case 'reminder':
        setShowReminderModal(true);
        break;
      case 'link':
        setShowLinkModal(true);
        break;
      case 'note':
        setShowNoteModal(true);
        break;
      case 'announcement':
        setShowAnnouncementModal(true);
        break;
    }
  };

  const cleanupVoiceCaptureResources = () => {
    if (voiceRafRef.current !== null) {
      window.cancelAnimationFrame(voiceRafRef.current);
      voiceRafRef.current = null;
    }
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current = null;
    }
    if (voiceAudioCtxRef.current) {
      void voiceAudioCtxRef.current.close().catch(() => {});
      voiceAudioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupVoiceCaptureResources();
      if (stagedVoiceNote?.url) {
        URL.revokeObjectURL(stagedVoiceNote.url);
      }
    };
  }, [stagedVoiceNote?.url]);

  useEffect(() => {
    return () => {
      if (stagedVideoReply?.previewUrl) {
        URL.revokeObjectURL(stagedVideoReply.previewUrl);
      }
    };
  }, [stagedVideoReply?.previewUrl]);

  useEffect(() => {
    setStagedVideoReply((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }, [activeConversationId]);

  useEffect(() => {
    // Reset voice preview and active search position when switching conversations
    setActiveSearchIdx(0);
    setStagedVoiceNote((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    if (recordingVoice && mediaRecorderRef.current) {
      discardOnStopRef.current = true;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      cleanupVoiceCaptureResources();
      setRecordingVoice(false);
      setRecordSeconds(0);
      setLiveVoiceLevels([]);
    }
  }, [activeConversationId]);

  const handleStartVoiceRecord = async () => {
    try {
      setSendError(null);
      if (stagedVoiceNote?.url) {
        URL.revokeObjectURL(stagedVoiceNote.url);
        setStagedVoiceNote(null);
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : 'audio/ogg';
      const recorder = MediaRecorder.isTypeSupported(mimeType)
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      voicePeaksRef.current = [];
      discardOnStopRef.current = false;
      recordStartMsRef.current = Date.now();
      setLiveVoiceLevels([]);

      // Attach Web Audio API AnalyserNode for live waveform amplitude bars
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          voiceAudioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.65;
          source.connect(analyser);
          const freqData = new Uint8Array(analyser.frequencyBinCount);
          let lastSampleAt = 0;

          const sampleAmplitude = (ts: number) => {
            if (!voiceStreamRef.current) return;
            if (ts - lastSampleAt >= 65) {
              lastSampleAt = ts;
              analyser.getByteTimeDomainData(freqData);
              let sumSq = 0;
              for (let i = 0; i < freqData.length; i += 1) {
                const centered = (freqData[i] - 128) / 128;
                sumSq += centered * centered;
              }
              const rms = Math.sqrt(sumSq / freqData.length);
              const normalized = Math.max(0.12, Math.min(1, rms * 3.8));
              voicePeaksRef.current.push(normalized);
              setLiveVoiceLevels((prev) => {
                const next = [...prev, normalized];
                return next.length > 48 ? next.slice(-48) : next;
              });
            }
            voiceRafRef.current = window.requestAnimationFrame(sampleAmplitude);
          };
          voiceRafRef.current = window.requestAnimationFrame(sampleAmplitude);
        } catch {
          // Graceful fallback if AudioContext fails to initialize
        }
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const shouldDiscard = discardOnStopRef.current;
        discardOnStopRef.current = false;
        const durationSec = Math.max(0.5, (Date.now() - recordStartMsRef.current) / 1000);
        const capturedPeaks = [...voicePeaksRef.current];
        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupVoiceCaptureResources();
        setRecordingVoice(false);
        setRecordSeconds(0);
        setLiveVoiceLevels([]);

        if (shouldDiscard) {
          audioChunksRef.current = [];
          return;
        }
        const blob = new Blob(audioChunksRef.current, { type: actualMime });
        if (blob.size > 0) {
          const ext = actualMime.includes('ogg')
            ? 'ogg'
            : actualMime.includes('mp4')
              ? 'm4a'
              : 'webm';
          const voiceFile = new File([blob], `voice-note-${Date.now()}.${ext}`, {
            type: actualMime.split(';')[0] || 'audio/webm',
          });
          const previewUrl = URL.createObjectURL(blob);
          setStagedVoiceNote({
            file: voiceFile,
            url: previewUrl,
            durationSec,
            livePeaks: capturedPeaks,
          });
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(120);
      setRecordingVoice(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      cleanupVoiceCaptureResources();
      setSendError('Microphone access is required to record voice messages.');
    }
  };

  const handleStopVoiceRecord = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleDiscardVoiceNote = () => {
    if (recordingVoice && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      discardOnStopRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      cleanupVoiceCaptureResources();
      setRecordingVoice(false);
      setRecordSeconds(0);
      setLiveVoiceLevels([]);
    }
    setStagedVoiceNote((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const handleReRecordVoiceNote = () => {
    handleDiscardVoiceNote();
    window.setTimeout(() => {
      void handleStartVoiceRecord();
    }, 60);
  };

  const handleSendStagedVoiceNote = async (note: StagedVoiceNote) => {
    if (!activeConversationId) return;
    setSending(true);
    setSendError(null);
    setUploadProgress(10);
    try {
      await onSendMessage(activeConversationId, '', note.file, {
        replyToMessageId: replyingTo?.id ?? null,
        onUploadProgress: (pct) => setUploadProgress(pct),
      });
      setReplyingTo(null);
      setStagedVoiceNote((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return null;
      });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to send voice note.');
      setLastFailedSend({ body: '', file: note.file });
    } finally {
      setSending(false);
      window.setTimeout(() => setUploadProgress(null), 350);
    }
  };

  const handleSendVideoReply = async (target: ChatMessage, payload: VideoReplyPayload) => {
    if (!activeConversationId) return;
    setSending(true);
    setSendError(null);
    setUploadProgress(10);
    try {
      const labelPrefix =
        payload.kind === 'video_reaction'
          ? `${payload.reactionEmoji} Video reaction`
          : 'Video reply';
      const bodyText = payload.caption
        ? `${labelPrefix} · ${payload.caption}`
        : labelPrefix;
      await onSendMessage(activeConversationId, bodyText, payload.file, {
        replyToMessageId: target.id,
        onUploadProgress: (pct) => setUploadProgress(pct),
      });
      setVideoReplyTarget(null);
      showToast(
        payload.kind === 'video_reaction' ? 'Video reaction sent' : 'Video reply sent',
      );
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to send video reply.');
      throw err;
    } finally {
      setSending(false);
      window.setTimeout(() => setUploadProgress(null), 350);
    }
  };

  const handleStageVideoReply = (target: ChatMessage, payload: VideoReplyPayload) => {
    const previewUrl = URL.createObjectURL(payload.file);
    setStagedVideoReply((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { target, payload, previewUrl };
    });
    setVideoReplyTarget(null);
  };

  const handleDiscardStagedVideoReply = () => {
    setStagedVideoReply((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  };

  const handleShareEnhancedLocation = async (payload: LocationSharePayload) => {
    if (!activeConversationId) return;
    setSending(true);
    setSendError(null);
    try {
      await onSendMessage(
        activeConversationId,
        `${payload.isLiveLocation ? 'Live location' : 'Shared location'}: ${payload.label}`,
        null,
        {
          locationLat: payload.lat,
          locationLng: payload.lng,
          locationLabel: payload.label,
          isLiveLocation: payload.isLiveLocation,
          liveLocationDurationMin: payload.liveLocationDurationMin,
          replyToMessageId: replyingTo?.id ?? null,
        },
      );
      setReplyingTo(null);
      showToast(payload.isLiveLocation ? 'Live location shared' : 'Static location shared');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to share location.');
      throw err;
    } finally {
      setSending(false);
    }
  };

  const handleStopLiveLocation = async (messageId: number) => {
    try {
      await apiFetch(`/api/messages/${messageId}/stop-live-location`, {
        method: 'POST',
      });
      if (activeConversationId && onRefreshMessages) {
        await onRefreshMessages(activeConversationId);
      }
      showToast('Live location sharing stopped');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to stop live location.');
    }
  };

  const handleShareRichCard = async (card: RichCardPayload) => {
    if (!activeConversationId) return;
    setSending(true);
    setSendError(null);
    const summaryText =
      card.kind === 'event'
        ? `Event: ${card.title} (${card.date} ${card.time})`
        : card.kind === 'link'
          ? `Link: ${card.title || card.url}`
          : card.kind === 'gif'
            ? `GIF: ${card.title}`
            : card.kind === 'sticker'
              ? `${card.emoji} ${card.label}`
              : card.kind === 'qr'
                ? `QR Code: ${card.label}`
                : card.kind === 'checklist'
                  ? `Checklist: ${card.title}`
                  : card.kind === 'reminder'
                    ? `Reminder: ${card.title}`
                    : card.kind === 'announcement'
                      ? `Announcement: ${card.title}`
                      : `Note: ${card.title}`;
    try {
      await onSendMessage(activeConversationId, summaryText, null, {
        richCardJson: JSON.stringify(card),
        replyToMessageId: replyingTo?.id ?? null,
      });
      setReplyingTo(null);
      showToast(
        card.kind === 'event'
          ? 'Event invitation shared'
          : card.kind === 'link'
            ? 'Website link shared'
            : card.kind === 'gif'
              ? 'GIF sent'
              : card.kind === 'sticker'
                ? 'Sticker sent'
                : card.kind === 'qr'
                  ? 'QR code shared'
                  : card.kind === 'checklist'
                    ? 'Shared checklist posted'
                    : card.kind === 'reminder'
                      ? 'Reminder scheduled & posted'
                      : card.kind === 'announcement'
                        ? 'Group announcement posted'
                        : 'Formatted note shared',
      );
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to share attachment.');
      throw err;
    } finally {
      setSending(false);
    }
  };

  const handleToggleChecklistItem = async (
    messageId: number,
    itemId: string,
    checked: boolean,
  ) => {
    try {
      await apiFetch(`/api/messages/${messageId}/checklist`, {
        method: 'PATCH',
        body: JSON.stringify({ itemId, checked }),
      });
      if (activeConversationId && onRefreshMessages) {
        await onRefreshMessages(activeConversationId);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update checklist.');
    }
  };

  const applyComposerFormat = (kind: 'bold' | 'italic' | 'underline' | 'bullet' | 'numbered') => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const selected = draft.slice(start, end);
    let next = draft;
    let cursorOffset = end;

    if (kind === 'bold' || kind === 'italic' || kind === 'underline') {
      const marker = kind === 'bold' ? '**' : kind === 'italic' ? '*' : '__';
      const inner = selected || 'text';
      next = `${draft.slice(0, start)}${marker}${inner}${marker}${draft.slice(end)}`;
      cursorOffset = start + marker.length + inner.length;
    } else if (kind === 'bullet') {
      const prefix = start > 0 && draft[start - 1] !== '\n' ? '\n- ' : '- ';
      next = `${draft.slice(0, start)}${prefix}${selected}${draft.slice(end)}`;
      cursorOffset = start + prefix.length + selected.length;
    } else {
      const prefix = start > 0 && draft[start - 1] !== '\n' ? '\n1. ' : '1. ';
      next = `${draft.slice(0, start)}${prefix}${selected}${draft.slice(end)}`;
      cursorOffset = start + prefix.length + selected.length;
    }
    handleDraftChange(next);
    window.setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(cursorOffset, cursorOffset);
    }, 0);
  };

  const handleRunSemanticSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = inChatSearchQuery.trim();
    if (!q || messages.length === 0) return;
    setSemanticSearching(true);
    setSemanticSummary(null);
    try {
      const indexed = messages
        .filter((m) => !m.deletedAt)
        .slice(-60)
        .map((m) => `[ID:${m.id}] ${m.senderDisplayName || 'Member'}: ${getMessagePlaintext(m)}`)
        .join('\n')
        .slice(0, 12000);
      const res = await apiFetch<{ result: string; matchedIds?: number[] }>(
        '/api/ai/messaging/assist',
        {
          method: 'POST',
          body: JSON.stringify({
            action: 'semantic_search',
            query: q,
            text: indexed,
          }),
        },
      );
      setSemanticMatchedIds(res.matchedIds ?? []);
      setSemanticSummary(res.result);
    } catch (err) {
      setSemanticSummary(err instanceof Error ? err.message : 'AI search failed.');
      setSemanticMatchedIds(null);
    } finally {
      setSemanticSearching(false);
    }
  };

  const handleForwardToConversation = async (targetConvId: number) => {
    if (!forwardingMessage) return;
    const text = getMessagePlaintext(forwardingMessage);
    try {
      await onSendMessage(targetConvId, text || 'Forwarded message', null, {
        forwardedFromId: forwardingMessage.id,
      });
      setForwardingMessage(null);
      onSelectConversation(targetConvId);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to forward message.');
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeConversationId) return;
    const allowTyping = currentUser.showTypingIndicator !== false;
    if (allowTyping) {
      onTypingSignal(activeConversationId, val.trim().length > 0);
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = window.setTimeout(() => {
        if (activeConversationId) onTypingSignal(activeConversationId, false);
      }, 3000);
    }
    // Debounced draft persistence to server
    if (draftSaveTimerRef.current) window.clearTimeout(draftSaveTimerRef.current);
    const convIdSnap = activeConversationId;
    draftSaveTimerRef.current = window.setTimeout(() => {
      void apiFetch(`/api/conversations/${convIdSnap}/draft`, {
        method: 'PUT',
        body: JSON.stringify({ draftText: val }),
      }).catch(() => {});
    }, 900);
  };

  const handleReactMessage = async (messageId: number, emoji: string) => {
    setReactingMsgId(null);
    try {
      await apiFetch(`/api/messages/${messageId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      if (activeConversationId && onRefreshMessages) {
        await onRefreshMessages(activeConversationId);
      }
    } catch {
      showToast('Could not update reaction.');
    }
  };

  const handleToggleStar = async (messageId: number) => {
    try {
      const res = await apiFetch<{ isStarred: boolean }>(`/api/messages/${messageId}/star`, {
        method: 'POST',
      });
      if (activeConversationId && onRefreshMessages) {
        await onRefreshMessages(activeConversationId);
      }
      showToast(res.isStarred ? 'Message starred' : 'Removed from starred');
    } catch {
      showToast('Could not update star status.');
    }
  };

  const handlePinMessage = async (messageId: number | null) => {
    if (!activeConversation) return;
    try {
      await apiFetch(`/api/conversations/${activeConversation.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ pinnedMessageId: messageId }),
      });
      await onRefreshConversations();
      showToast(messageId ? 'Message pinned to top of chat' : 'Pinned message removed');
    } catch {
      showToast('Could not pin message.');
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(getMessagePlaintext(msg));
      showToast('Message copied to clipboard');
    } catch {
      showToast('Clipboard copy unavailable.');
    }
  };

  const handleTranslateMessage = async (msg: ChatMessage) => {
    const text = getMessagePlaintext(msg);
    if (!text) return;
    setTranslatingMsgId(msg.id);
    try {
      const targetCode = chatTranslateLang || 'te';
      const targetMeta = TRANSLATE_LANGUAGES.find((l) => l.code === targetCode);
      const res = await apiFetch<{ translatedText: string }>('/api/ai/translate', {
        method: 'POST',
        body: JSON.stringify({ text, targetLanguage: targetCode }),
      });
      setTranslatedByMsgId((prev) => ({
        ...prev,
        [msg.id]: `${targetMeta?.label || targetCode}: ${res.translatedText}`,
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslatingMsgId(null);
    }
  };

  const handleSaveToDeepMemory = async (msg: ChatMessage) => {
    const text = getMessagePlaintext(msg);
    if (!text) return;
    try {
      await apiFetch('/api/memory', {
        method: 'POST',
        body: JSON.stringify({
          title: `Chat note from ${msg.senderDisplayName || 'Message'}`,
          content: text,
          itemType: 'message',
          folder: 'Saved Chats',
          sourceConversationId: activeConversationId ?? undefined,
          sourceMessageId: msg.id,
        }),
      });
      showToast('Saved to Deep Memory');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save to Deep Memory.');
    }
  };

  const handleToggleDictation = () => {
    if (dictating) {
      dictateStopRef.current?.();
      dictateStopRef.current = null;
      setDictating(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      showToast('Speech-to-text is not supported in this browser.');
      return;
    }
    setDictating(true);
    const stop = startBrowserSpeechRecognition({
      lang: uiLanguage,
      continuous: true,
      interimResults: false,
      onTranscript: (transcript, isFinal) => {
        if (!isFinal || !transcript.trim()) return;
        setDraft((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()));
      },
      onError: () => {
        setDictating(false);
      },
      onEnd: () => {
        setDictating(false);
      },
    });
    dictateStopRef.current = stop;
  };

  const handleVotePoll = async (pollId: number, optionId: number) => {
    try {
      await apiFetch(`/api/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      if (activeConversationId && onRefreshMessages) {
        await onRefreshMessages(activeConversationId);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit poll vote.');
    }
  };

  const handleClosePoll = async (pollId: number) => {
    setClosingPollId(pollId);
    try {
      await apiFetch(`/api/polls/${pollId}/close`, {
        method: 'POST',
      });
      if (activeConversationId && onRefreshMessages) {
        await onRefreshMessages(activeConversationId);
      }
      showToast('Poll voting closed');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to close poll.');
    } finally {
      setClosingPollId(null);
    }
  };

  const handleShareContact = async (user: DirectoryUser) => {
    if (!activeConversationId) return;
    const cardPayload = JSON.stringify({
      id: user.id,
      displayName: user.displayName,
      username: user.username,
      avatarUrl: user.avatarUrl,
      phoneNumber: user.phoneNumber || null,
      bio: user.bio || '',
    });
    await onSendMessage(
      activeConversationId,
      `Shared contact: ${user.displayName} (@${user.username})`,
      null,
      { contactCardJson: cardPayload },
    );
    showToast(`Shared ${user.displayName}'s contact card`);
  };

  const handleUpdateConvSetting = async (patch: {
    disappearingTtlSec?: number | null;
    wallpaper?: string;
  }) => {
    if (!activeConversation) return;
    try {
      await apiFetch(`/api/conversations/${activeConversation.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await onRefreshConversations();
      setDrawerNotice('Conversation settings updated.');
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Could not save setting.');
    }
  };

  const handleExportChat = async () => {
    if (!activeConversation || !activeMeta) return;
    try {
      const lines = messages.map((m) => {
        const ts = new Date(m.createdAt).toLocaleString();
        const sender = m.senderDisplayName || 'Member';
        const content = getMessagePlaintext(m);
        return `[${ts}] ${sender}: ${content}`;
      });
      const header = `Deep Connect Chat Export — ${activeMeta.title}\nExported: ${new Date().toLocaleString()}\n========================================\n\n`;
      const blob = new Blob([header + lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `deep-connect-${activeMeta.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Chat transcript exported');
    } catch {
      showToast('Could not export chat.');
    }
  };

  const handleGroupAvatarUpload = async (file: File) => {
    if (!activeConversation) return;
    setUploadingGroupAvatar(true);
    try {
      const form = new FormData();
      form.append('avatar', file);
      await apiUpload(`/api/conversations/${activeConversation.id}/avatar`, form, 'POST');
      await onRefreshConversations();
      setDrawerNotice('Group profile picture updated.');
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingGroupAvatar(false);
    }
  };

  const handleToggleMemberAdmin = async (memberId: number, currentRole: string) => {
    if (!activeConversation) return;
    const nextRole = currentRole === 'admin' ? 'member' : 'admin';
    try {
      await apiFetch(
        `/api/conversations/${activeConversation.id}/members/${memberId}/role`,
        {
          method: 'PATCH',
          body: JSON.stringify({ role: nextRole }),
        },
      );
      await onRefreshConversations();
      setDrawerNotice(nextRole === 'admin' ? 'Promoted to group admin.' : 'Changed to member.');
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const handleBulkAction = async (action: 'copy' | 'star' | 'delete') => {
    const selected = messages.filter((m) => selectedMsgIds.has(m.id));
    if (selected.length === 0) return;
    if (action === 'copy') {
      const combined = selected
        .map((m) => `${m.senderDisplayName || 'Member'}: ${getMessagePlaintext(m)}`)
        .join('\n');
      await navigator.clipboard.writeText(combined).catch(() => {});
      showToast(`Copied ${selected.length} messages`);
    } else if (action === 'star') {
      for (const m of selected) {
        if (!m.isStarred) {
          await apiFetch(`/api/messages/${m.id}/star`, { method: 'POST' }).catch(() => {});
        }
      }
      if (activeConversationId && onRefreshMessages) await onRefreshMessages(activeConversationId);
      showToast(`Starred ${selected.length} messages`);
    } else if (action === 'delete') {
      for (const m of selected) {
        if (m.senderId === currentUser.id) {
          await onDeleteMessage(m.id).catch(() => {});
        }
      }
      showToast('Deleted selected messages');
    }
    setSelectMode(false);
    setSelectedMsgIds(new Set());
  };

  const executeSendPayload = async (bodyText: string, fileToSend: File | null) => {
    if (!activeConversationId) return;
    if (!bodyText.trim() && !fileToSend) return;

    setSendError(null);
    setLastFailedSend(null);
    setSending(true);
    if (fileToSend) setUploadProgress(8);
    try {
      if (editingMessage) {
        await onEditMessage(activeConversationId, editingMessage.id, bodyText.trim());
        setEditingMessage(null);
      } else {
        await onSendMessage(activeConversationId, bodyText.trim(), fileToSend, {
          replyToMessageId: replyingTo?.id ?? null,
          onUploadProgress: fileToSend ? (pct) => setUploadProgress(pct) : undefined,
        });
        setReplyingTo(null);
      }
      setDraft('');
      setSelectedFile(null);
      setShowEmojiPicker(false);
      setShowAttachMenu(false);
      onTypingSignal(activeConversationId, false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (mediaInputRef.current) mediaInputRef.current.value = '';
      if (docInputRef.current) docInputRef.current.value = '';
      if (audioInputRef.current) audioInputRef.current.value = '';
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to send message.');
      setLastFailedSend({ body: bodyText, file: fileToSend });
    } finally {
      setSending(false);
      if (fileToSend) {
        window.setTimeout(() => setUploadProgress(null), 350);
      }
    }
  };

  const handleSubmitMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSendPayload(draft, selectedFile);
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      setShowAttachMenu(false);
      setShowEmojiPicker(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && e2eeReady && (draft.trim() || selectedFile)) {
        void executeSendPayload(draft, selectedFile);
      }
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file') {
        const pastedFile = item.getAsFile();
        if (pastedFile) {
          e.preventDefault();
          handleSelectValidatedFile(pastedFile, 'any');
          return;
        }
      }
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupError(null);
    setGroupSubmitting(true);
    try {
      const res = await apiFetch<{ conversation: ConversationSummary }>(
        '/api/conversations/group',
        {
          method: 'POST',
          body: JSON.stringify({
            name: groupName,
            description: groupDesc,
            memberIds: selectedMemberIds,
          }),
        },
      );
      await onRefreshConversations();
      setShowCreateGroup(false);
      setGroupName('');
      setGroupDesc('');
      setSelectedMemberIds([]);
      if (res.conversation) {
        onSelectConversation(res.conversation.id);
      }
    } catch (err) {
      setGroupError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      setGroupSubmitting(false);
    }
  };

  const handleUpdateGroupProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation) return;
    setDrawerNotice(null);
    try {
      await apiFetch(`/api/conversations/${activeConversation.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editGroupName,
          description: editGroupDesc,
        }),
      });
      await onRefreshConversations();
      setDrawerNotice('Group profile saved.');
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleAddMember = async () => {
    if (!activeConversation || !addMemberUserId) return;
    setDrawerNotice(null);
    try {
      await apiFetch(`/api/conversations/${activeConversation.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId: Number(addMemberUserId) }),
      });
      setAddMemberUserId('');
      await onRefreshConversations();
      await onSyncChannelKeys(activeConversation.id);
      setDrawerNotice('Member added and channel encryption key synced.');
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Could not add member.');
    }
  };

  const handleRotateKey = async () => {
    if (!activeConversation) return;
    setDrawerNotice(null);
    setRotatingKey(true);
    try {
      await onRotateChannelKey(activeConversation.id);
      setDrawerNotice('Channel encryption key rotated to a new AES-256-GCM key version.');
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Unable to rotate channel key.');
    } finally {
      setRotatingKey(false);
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    if (!activeConversation) return;
    setDrawerNotice(null);
    try {
      await apiFetch(
        `/api/conversations/${activeConversation.id}/members/${memberId}`,
        { method: 'DELETE' },
      );
      await onRefreshConversations();
      if (memberId === currentUser.id) {
        onSelectConversation(null);
        setShowInfoDrawer(false);
      } else {
        setDrawerNotice('Member removed.');
      }
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleBlockDirectPeer = async (peerId: number, peerName: string) => {
    try {
      await apiFetch('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ userId: peerId }),
      });
      setDrawerNotice(`${peerName} has been blocked. They can no longer send you direct messages.`);
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Unable to block user.');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation) return;
    const meta = getConversationMeta(activeConversation);
    setReportSubmitting(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          reportedUserId: meta.otherMember?.id,
          conversationId: activeConversation.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      setShowReportModal(false);
      setReportDetails('');
      setDrawerNotice('Report submitted to Trust & Safety administrators.');
    } catch (err) {
      setDrawerNotice(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  const activeMeta = activeConversation ? getConversationMeta(activeConversation) : null;
  const isGroupAdmin =
    activeConversation?.type === 'group' &&
    (activeConversation.myRole === 'owner' || activeConversation.myRole === 'admin');

  const availableContactsToAdd = useMemo(() => {
    if (!activeConversation) return [];
    const currentMemberIds = new Set(activeConversation.members.map((m) => m.id));
    return directoryUsers.filter((u) => !currentMemberIds.has(u.id) && !u.isBlocked);
  }, [activeConversation, directoryUsers]);

  const typingNames = useMemo(() => {
    if (!activeConversation || typingUserIds.length === 0) return [];
    return typingUserIds
      .map((id) => activeConversation.members.find((m) => m.id === id)?.displayName)
      .filter((n): n is string => Boolean(n));
  }, [activeConversation, typingUserIds]);

  const typingIndicatorText = useMemo(() => {
    if (typingUserIds.length === 0) return null;
    if (activeConversation?.type !== 'direct' && typingUserIds.length >= 2) {
      return `${typingUserIds.length} people are typing...`;
    }
    if (typingNames.length === 1) {
      return `${typingNames[0]} is typing...`;
    }
    if (typingNames.length >= 2) {
      return `${typingNames.length} people are typing...`;
    }
    return 'Someone is typing...';
  }, [activeConversation?.type, typingNames, typingUserIds.length]);

  const detectedDraftLink = useMemo(() => {
    const m = draft.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
    if (!m) return null;
    try {
      const u = new URL(m[0]);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return { url: u.toString(), domain: u.hostname.replace(/^www\./, '') };
    } catch {
      return null;
    }
  }, [draft]);

  const mentionMatch = useMemo(() => {
    if (!activeConversation || activeConversation.type === 'direct') return null;
    const m = draft.match(/(?:^|\s)@([a-zA-Z0-9._-]{0,24})$/);
    if (!m) return null;
    const q = m[1].toLowerCase();
    const candidates = activeConversation.members.filter(
      (mem) =>
        mem.id !== currentUser.id &&
        (mem.username.toLowerCase().includes(q) || mem.displayName.toLowerCase().includes(q)),
    );
    return candidates.length > 0 ? { query: m[1], candidates: candidates.slice(0, 6) } : null;
  }, [activeConversation, currentUser.id, draft]);

  const handleInsertMention = (username: string) => {
    const next = draft.replace(/(^|\s)@[a-zA-Z0-9._-]{0,24}$/, `$1@${username} `);
    handleDraftChange(next);
    textareaRef.current?.focus();
  };

  const isMessageReadByOthers = (msg: ChatMessage) => {
    if (!activeConversation || msg.senderId !== currentUser.id) return false;
    return activeConversation.members.some(
      (m) =>
        m.id !== currentUser.id &&
        m.lastReadMessageId !== null &&
        m.lastReadMessageId >= msg.id,
    );
  };

  return (
    <div className="h-full flex bg-white dark:bg-[#09090B] overflow-hidden">
      {/* LEFT PANEL: CONVERSATION LIST */}
      <aside
        className={`${
          activeConversationId ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-80 xl:w-96 flex-col border-r border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] shrink-0`}
      >
        <div className="p-4 border-b border-[#DFDDD5] dark:border-[#27272A] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Messages
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                E2EE Chats, Groups & Communities
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowStarredModal(true)}
                title="Starred messages"
                className="p-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer"
              >
                <Star className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenContacts}
                title="New chat"
                className="p-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-[#F4F4F5] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowCreateGroup(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#2563EB] to-[#7C3AED] hover:opacity-95 rounded-lg transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                New Group
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#525763] dark:text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/70 dark:bg-[#09090B] text-[#111318] dark:text-white placeholder:text-[#525763] dark:placeholder:text-[#71717A] focus:bg-white dark:focus:bg-[#09090B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          {/* Segmented filter tabs including Unread, Groups & Archived */}
          <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#F4F3EF] dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A]">
            {(['all', 'unread', 'direct', 'group', 'archived'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterType(tab)}
                className={`py-1.5 text-[11px] font-semibold rounded-md capitalize transition-colors cursor-pointer ${
                  filterType === tab
                    ? 'bg-white dark:bg-[#18181D] text-[#2563EB] dark:text-[#818CF8] shadow-xs'
                    : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                {tab === 'all'
                  ? 'All'
                  : tab === 'unread'
                    ? 'Unread'
                    : tab === 'direct'
                      ? 'Direct'
                      : tab === 'group'
                        ? 'Groups'
                        : 'Archive'}
              </button>
            ))}
          </div>

          {/* Quick links: Channels & Linked Devices */}
          {(onOpenChannels || onOpenLinkedDevices) && (
            <div className="grid grid-cols-2 gap-1.5">
              {onOpenChannels && (
                <button
                  type="button"
                  onClick={onOpenChannels}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/60 dark:bg-[#18181D] text-xs font-semibold text-[#111318] dark:text-[#F4F4F5] hover:border-[#2563EB]/60 dark:hover:border-[#6366F1]/60 transition-colors cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#818CF8]" />
                  Channels
                </button>
              )}
              {onOpenLinkedDevices && (
                <button
                  type="button"
                  onClick={onOpenLinkedDevices}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/60 dark:bg-[#18181D] text-xs font-semibold text-[#111318] dark:text-[#F4F4F5] hover:border-[#7C3AED]/60 dark:hover:border-[#A78BFA]/60 transition-colors cursor-pointer"
                >
                  <MonitorSmartphone className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
                  Linked Devices
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#DFDDD5]/60 dark:divide-[#27272A]">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-[#111318] dark:text-white">
                No conversations yet
              </p>
              <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                Start a private encrypted direct message, join a public channel, or create a group for your circle.
              </p>
              <div className="flex justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenContacts}
                  className="px-3.5 py-2 text-xs font-semibold text-[#111318] dark:text-white border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#18181D] rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] transition-colors cursor-pointer"
                >
                  New Chat
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(true)}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] rounded-lg hover:opacity-95 transition-opacity cursor-pointer"
                >
                  Create Group
                </button>
              </div>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const meta = getConversationMeta(conv);
              const isSelected = conv.id === activeConversationId;
              return (
                  <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className={`w-full px-4 py-3.5 flex items-start gap-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0866FF]/10 dark:bg-[#0866FF]/18 border-l-2 border-[#0866FF]'
                      : 'hover:bg-[#F4F3EF]/80 dark:hover:bg-[#18181D]'
                  }`}
                >
                  <UserAvatar
                    name={meta.title}
                    avatarUrl={meta.avatarUrl}
                    size="md"
                    presence={meta.presence}
                    showPresence={conv.type === 'direct'}
                    isGroup={conv.type === 'group' || conv.type === 'community'}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-[#111318] dark:text-white truncate flex items-center gap-1">
                        {conv.isPinned && <Pin className="w-3 h-3 text-[#0866FF] dark:text-[#60A5FA] shrink-0" />}
                        {conv.isLocked && <Lock className="w-3 h-3 text-[#6428E8] dark:text-[#A78BFA] shrink-0" />}
                        <span className="truncate">{meta.title}</span>
                        {conv.isMuted && <BellOff className="w-3 h-3 text-[#525763] dark:text-[#A1A1AA] shrink-0" />}
                      </p>
                      <span className="text-[11px] font-mono text-[#525763] dark:text-[#A1A1AA] tabular-nums shrink-0">
                        {formatRelativeTime(
                          conv.lastMessage?.createdAt || conv.updatedAt,
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {conv.isLocked && !unlockedConvIds.has(conv.id) ? (
                          <span className="italic text-purple-600 dark:text-purple-400">
                            Locked conversation · PIN required
                          </span>
                        ) : conv.draftText ? (
                          <span>
                            <span className="font-semibold text-rose-500">Draft:</span>{' '}
                            {conv.draftText}
                          </span>
                        ) : conv.lastMessage ? (
                          conv.lastMessage.deletedAt ? (
                            'Message deleted'
                          ) : conv.lastMessage.isEncrypted ? (
                            decryptedPreviews[conv.id] ||
                            (conv.lastMessage.attachmentName
                              ? `Encrypted attachment: ${conv.lastMessage.attachmentName}`
                              : 'End-to-end encrypted message')
                          ) : (
                            conv.lastMessage.body ||
                            (conv.lastMessage.locationLabel
                              ? `Location: ${conv.lastMessage.locationLabel}`
                              : `Attachment: ${conv.lastMessage.attachmentName || 'File'}`)
                          )
                        ) : conv.type === 'group' || conv.type === 'community' ? (
                          conv.description || `${conv.members.length} members`
                        ) : (
                          'End-to-end encrypted channel'
                        )}
                      </p>
                      {conv.unreadCount > 0 && (
                        <span className="font-mono text-[11px] font-semibold text-[#4338CA] dark:text-blue-400 tabular-nums shrink-0">
                          {conv.unreadCount} new
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* CENTER PANEL: ACTIVE CHAT */}
      <section
        className={`${
          activeConversationId ? 'flex' : 'hidden lg:flex'
        } flex-1 flex-col min-w-0 bg-[#F4F3EF] dark:bg-[#09090B]`}
      >
        {!activeConversation || !activeMeta ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="max-w-sm space-y-4">
              <div className="w-12 h-12 rounded-xl bg-[#111115] dark:bg-[#4338CA] text-white flex items-center justify-center mx-auto">
                <MessageSquarePlus className="w-6 h-6" />
              </div>
              <h3 className="font-display text-xl font-bold text-[#111115] dark:text-white">
                Select a conversation
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Choose an active thread from the sidebar, find a contact, or start a new encrypted group room.
              </p>
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenContacts}
                  className="px-4 py-2 text-xs font-semibold text-[#111115] dark:text-white bg-white dark:bg-[#111115] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Find Contacts
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg cursor-pointer"
                >
                  Create Group
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <div className="h-16 px-4 sm:px-6 bg-white dark:bg-[#111115] border-b border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectConversation(null)}
                  className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeMeta.otherMember && onOpenProfile) {
                      onOpenProfile(activeMeta.otherMember.id);
                    }
                  }}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <UserAvatar
                    name={activeMeta.title}
                    avatarUrl={activeMeta.avatarUrl}
                    size="sm"
                    presence={activeMeta.presence}
                    showPresence={activeConversation.type === 'direct'}
                    isGroup={activeConversation.type !== 'direct'}
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-sm sm:text-base font-bold text-[#111115] dark:text-white truncate">
                      {activeMeta.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {activeConversation.type !== 'direct' ? (
                        <>
                          {activeConversation.type === 'community' ? 'Community' : 'Group'} ·{' '}
                          {activeConversation.members.length} members ·{' '}
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <Lock className="w-3 h-3 inline" />
                            E2EE v{activeConversation.e2eeKeyVersion || 1}
                          </span>
                        </>
                      ) : (
                        <>
                          {activeMeta.subtitle} ·{' '}
                          <span className="capitalize">
                            {activeMeta.presence || 'offline'}
                          </span>{' '}
                          ·{' '}
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <Lock className="w-3 h-3 inline" />
                            E2EE v{activeConversation.e2eeKeyVersion || 1}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </button>
              </div>

              {/* Call + Pin/Mute/Archive + Details Controls */}
              <div className="flex items-center gap-1 shrink-0">
                {onStartCall && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const peer =
                          activeMeta.otherMember ||
                          activeConversation.members.find((m) => m.id !== currentUser.id) ||
                          activeConversation.members[0];
                        if (!peer) return;
                        onStartCall({
                          targetUser: {
                            id: peer.id,
                            displayName:
                              activeConversation.type === 'direct'
                                ? peer.displayName
                                : activeMeta.title,
                            username: peer.username,
                            avatarUrl: peer.avatarUrl,
                          },
                          callType: activeConversation.type === 'direct' ? 'voice' : 'group',
                          conversationId: activeConversation.id,
                        });
                      }}
                      title="Start Voice Call"
                      className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const peer =
                          activeMeta.otherMember ||
                          activeConversation.members.find((m) => m.id !== currentUser.id) ||
                          activeConversation.members[0];
                        if (!peer) return;
                        onStartCall({
                          targetUser: {
                            id: peer.id,
                            displayName:
                              activeConversation.type === 'direct'
                                ? peer.displayName
                                : activeMeta.title,
                            username: peer.username,
                            avatarUrl: peer.avatarUrl,
                          },
                          callType: activeConversation.type === 'direct' ? 'video' : 'group',
                          conversationId: activeConversation.id,
                        });
                      }}
                      title="Start Video Call"
                      className="p-2 rounded-lg text-[#4338CA] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setInChatSearchOpen((v) => !v)}
                  title="Search messages in chat"
                  className={`p-2 rounded-lg cursor-pointer ${
                    inChatSearchOpen
                      ? 'text-[#4338CA] bg-blue-50 dark:bg-blue-950/40'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectMode((v) => !v);
                    setSelectedMsgIds(new Set());
                  }}
                  title="Select multiple messages"
                  className={`p-2 rounded-lg cursor-pointer ${
                    selectMode
                      ? 'text-[#4338CA] bg-blue-50 dark:bg-blue-950/40'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <CheckSquare className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleConvPref(activeConversation, 'isPinned')}
                  title={activeConversation.isPinned ? 'Unpin chat' : 'Pin chat'}
                  className={`hidden sm:inline-flex p-2 rounded-lg cursor-pointer ${
                    activeConversation.isPinned
                      ? 'text-[#4338CA] bg-blue-50 dark:bg-blue-950/40'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Pin className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleConvPref(activeConversation, 'isMuted')}
                  title={activeConversation.isMuted ? 'Unmute notifications' : 'Mute chat'}
                  className={`hidden sm:inline-flex p-2 rounded-lg cursor-pointer ${
                    activeConversation.isMuted
                      ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/40'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <BellOff className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleConvPref(activeConversation, 'isArchived')}
                  title={activeConversation.isArchived ? 'Unarchive chat' : 'Archive chat'}
                  className={`hidden md:inline-flex p-2 rounded-lg cursor-pointer ${
                    activeConversation.isArchived
                      ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Archive className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowInfoDrawer((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
                    showInfoDrawer
                      ? 'bg-[#111115] dark:bg-[#4338CA] text-white border-[#111115] dark:border-[#4338CA]'
                      : 'bg-white dark:bg-[#111115] text-slate-700 dark:text-slate-200 border-[#DFDDD5] dark:border-[#27272A] hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Info className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Details</span>
                </button>
              </div>
            </div>

            {/* Real-Time In-Chat Search Bar (Live Highlight + Jump + AI Search) */}
            {inChatSearchOpen && (() => {
              const rawQuery = inChatSearchQuery.trim();
              const lowerQ = rawQuery.toLowerCase();
              const liveMatchIds = !semanticSearchMode && lowerQ
                ? messages
                    .filter((m) => {
                      if (m.deletedAt) return false;
                      const hay = [
                        getMessagePlaintext(m),
                        m.senderDisplayName || '',
                        m.attachmentName || '',
                        m.locationLabel || '',
                        m.poll?.question || '',
                      ]
                        .join(' ')
                        .toLowerCase();
                      return hay.includes(lowerQ);
                    })
                    .map((m) => m.id)
                : semanticSearchMode && semanticMatchedIds
                  ? semanticMatchedIds
                  : [];
              const safeIdx =
                liveMatchIds.length > 0 ? activeSearchIdx % liveMatchIds.length : 0;
              const jumpToMatch = (nextIdx: number) => {
                if (liveMatchIds.length === 0) return;
                const wrapped = (nextIdx + liveMatchIds.length) % liveMatchIds.length;
                setActiveSearchIdx(wrapped);
                const targetId = liveMatchIds[wrapped];
                const node = messageNodeRefs.current.get(targetId);
                if (node) {
                  node.scrollIntoView({ behavior: disableChatMotion ? 'auto' : 'smooth', block: 'center' });
                }
              };

              return (
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#18181D] border-b border-[#DFDDD5] dark:border-[#27272A] space-y-2">
                  <form
                    onSubmit={(e) => {
                      if (semanticSearchMode) {
                        void handleRunSemanticSearch(e);
                      } else {
                        e.preventDefault();
                        jumpToMatch(safeIdx + 1);
                      }
                    }}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                  >
                    <Search className="w-3.5 h-3.5 text-[#0866FF] shrink-0" />
                    <input
                      type="search"
                      value={inChatSearchQuery}
                      onChange={(e) => {
                        setInChatSearchQuery(e.target.value);
                        setActiveSearchIdx(0);
                        if (!e.target.value.trim()) {
                          setSemanticMatchedIds(null);
                          setSemanticSummary(null);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setInChatSearchQuery('');
                          setSemanticMatchedIds(null);
                          setSemanticSummary(null);
                          setInChatSearchOpen(false);
                        } else if (e.key === 'Enter' && e.shiftKey && !semanticSearchMode) {
                          e.preventDefault();
                          jumpToMatch(safeIdx - 1);
                        }
                      }}
                      placeholder={
                        semanticSearchMode
                          ? 'Ask in natural language (e.g. "what time is the meeting?")...'
                          : 'Search messages, files, or senders in this chat...'
                      }
                      aria-label="Search messages in active conversation"
                      className="flex-1 min-w-[140px] bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                      autoFocus
                    />

                    {/* Real-time match counter & prev/next jump controls */}
                    {rawQuery && !semanticSearchMode && (
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] text-[#525763] dark:text-[#A1A1AA] tabular-nums">
                          {liveMatchIds.length > 0
                            ? `${safeIdx + 1}/${liveMatchIds.length}`
                            : '0/0'}
                        </span>
                        <button
                          type="button"
                          disabled={liveMatchIds.length === 0}
                          onClick={() => jumpToMatch(safeIdx - 1)}
                          aria-label="Previous search match"
                          title="Previous match (Shift+Enter)"
                          className="p-1 rounded-lg bg-white dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:border-[#0866FF] disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={liveMatchIds.length === 0}
                          onClick={() => jumpToMatch(safeIdx + 1)}
                          aria-label="Next search match"
                          title="Next match (Enter)"
                          className="p-1 rounded-lg bg-white dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:border-[#0866FF] disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSearchFilterOnly((v) => !v)}
                          title={searchFilterOnly ? 'Showing only matches (click to show full context)' : 'Highlighting in context (click to filter only matches)'}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer shrink-0 ${
                            searchFilterOnly
                              ? 'bg-[#0866FF] border-[#0866FF] text-white'
                              : 'bg-white dark:bg-[#09090B] border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Filter className="w-3 h-3" />
                          <span className="hidden sm:inline">{searchFilterOnly ? 'Filtered' : 'Filter'}</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSemanticSearchMode((v) => !v);
                        setSemanticMatchedIds(null);
                        setSemanticSummary(null);
                        setActiveSearchIdx(0);
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer shrink-0 ${
                        semanticSearchMode
                          ? 'bg-[#6428E8] text-white'
                          : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      AI Search
                    </button>
                    {semanticSearchMode && rawQuery && (
                      <button
                        type="submit"
                        disabled={semanticSearching}
                        className="px-2.5 py-1 rounded-lg bg-[#0866FF] text-white text-[10px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {semanticSearching ? 'Searching...' : 'Ask'}
                      </button>
                    )}
                    {inChatSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setInChatSearchQuery('');
                          setSemanticMatchedIds(null);
                          setSemanticSummary(null);
                          setActiveSearchIdx(0);
                        }}
                        className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Close search"
                      onClick={() => {
                        setInChatSearchOpen(false);
                        setInChatSearchQuery('');
                        setSemanticMatchedIds(null);
                        setSemanticSummary(null);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                  {semanticSummary && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#6428E8]/10 border border-[#6428E8]/25 text-[11px] text-[#111115] dark:text-purple-200 flex items-center justify-between gap-2">
                      <span>{semanticSummary}</span>
                      {semanticMatchedIds && (
                        <span className="font-mono text-[10px] opacity-80 shrink-0">
                          {semanticMatchedIds.length} match{semanticMatchedIds.length === 1 ? '' : 'es'}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Disappearing Timer & Pinned Message Banner */}
            {(activeConversation.disappearingTtlSec || activeConversation.pinnedMessageId) && (
              <div className="px-4 py-2 bg-blue-50/80 dark:bg-[#18181D] border-b border-blue-200/70 dark:border-blue-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                {activeConversation.pinnedMessageId && (() => {
                  const pinnedMsg = messages.find(
                    (m) => m.id === activeConversation.pinnedMessageId,
                  );
                  return (
                    <div className="flex items-center gap-2 min-w-0">
                      <Pin className="w-3.5 h-3.5 text-[#4338CA] shrink-0" />
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        <strong>Pinned:</strong>{' '}
                        {pinnedMsg ? getMessagePlaintext(pinnedMsg) : 'Pinned message'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handlePinMessage(null)}
                        className="text-[11px] text-slate-500 hover:text-rose-500 cursor-pointer shrink-0"
                      >
                        Unpin
                      </button>
                    </div>
                  );
                })()}
                {activeConversation.disappearingTtlSec ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-300 ml-auto">
                    <Clock className="w-3.5 h-3.5" />
                    Disappearing messages:{' '}
                    {activeConversation.disappearingTtlSec >= 86400 * 90
                      ? '90 days'
                      : activeConversation.disappearingTtlSec >= 86400 * 7
                        ? '7 days'
                        : '24 hours'}
                  </span>
                ) : null}
              </div>
            )}

            {/* Multiple Selection Action Bar */}
            {selectMode && (
              <div className="px-4 py-2 bg-[#111115] text-white flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold">
                  {selectedMsgIds.size} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedMsgIds.size === 0}
                    onClick={() => void handleBulkAction('copy')}
                    className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </button>
                  <button
                    type="button"
                    disabled={selectedMsgIds.size === 0}
                    onClick={() => void handleBulkAction('star')}
                    className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                  >
                    <Star className="w-3.5 h-3.5" /> Star
                  </button>
                  <button
                    type="button"
                    disabled={selectedMsgIds.size === 0}
                    onClick={() => void handleBulkAction('delete')}
                    className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode(false);
                      setSelectedMsgIds(new Set());
                    }}
                    className="px-2 py-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {toastNotice && (
              <div className="px-4 py-1.5 bg-emerald-600 text-white text-xs font-medium text-center">
                {toastNotice}
              </div>
            )}

            {/* Locked Chat Gate */}
            {activeConversation.isLocked && !unlockedConvIds.has(activeConversation.id) ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-purple-600/15 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <h3 className="font-display text-lg font-bold text-[#111115] dark:text-white">
                    This chat is locked
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Enter your secret PIN to view messages in {activeMeta.title}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLockModalMode('unlock')}
                  className="px-5 py-2.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-2"
                >
                  <Unlock className="w-4 h-4" /> Unlock with PIN
                </button>
              </div>
            ) : (
            <>
            {/* Messages Feed */}
            <div
              className={`flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 ${getWallpaperClass(
                activeConversation.wallpaper || currentUser.chatWallpaper,
              )}`}
            >
              {loadingMessages ? (
                <div className="space-y-3 py-4">
                  {[1, 2, 3].map((k) => (
                    <div
                      key={k}
                      className="h-14 w-64 rounded-xl bg-slate-200/70 dark:bg-[#18181D] animate-pulse"
                    />
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#111318] dark:text-white">
                    No messages in this conversation yet
                  </p>
                  <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                    Send a message or attach a document below to begin.
                  </p>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {(() => {
                    const searchLower = inChatSearchQuery.trim().toLowerCase();
                    const exactMatchIds =
                      inChatSearchOpen && !semanticSearchMode && searchLower
                        ? messages
                            .filter((msg) => {
                              if (msg.deletedAt) return false;
                              return [
                                getMessagePlaintext(msg),
                                msg.senderDisplayName || '',
                                msg.attachmentName || '',
                                msg.locationLabel || '',
                                msg.poll?.question || '',
                              ]
                                .join(' ')
                                .toLowerCase()
                                .includes(searchLower);
                            })
                            .map((m) => m.id)
                        : [];
                    const activeMatchedId =
                      exactMatchIds.length > 0
                        ? exactMatchIds[activeSearchIdx % exactMatchIds.length]
                        : null;
                    const exactMatchSet = new Set(exactMatchIds);

                    const visibleMessages = messages.filter((msg) => {
                      if (semanticSearchMode && semanticMatchedIds !== null) {
                        return semanticMatchedIds.includes(msg.id);
                      }
                      if (inChatSearchOpen && searchFilterOnly && searchLower && !semanticSearchMode) {
                        return exactMatchSet.has(msg.id);
                      }
                      return true;
                    });
                    const animateFromIdx = Math.max(0, visibleMessages.length - 14);
                    return visibleMessages.map((msg, idx) => {
                      const isOwn = msg.senderId === currentUser.id;
                      const isSearchMatch = exactMatchSet.has(msg.id);
                      const isActiveSearchMatch = activeMatchedId === msg.id;
                      const readByPeer = isMessageReadByOthers(msg);
                      const repliedMsg = msg.replyToMessageId
                        ? messages.find((m) => m.id === msg.replyToMessageId) ?? null
                        : null;
                      const contactCard = (() => {
                        if (!msg.contactCardJson) return null;
                        try {
                          return JSON.parse(msg.contactCardJson) as {
                            id: number;
                            displayName: string;
                            username: string;
                            avatarUrl?: string;
                            phoneNumber?: string | null;
                          };
                        } catch {
                          return null;
                        }
                      })();
                      const isChecked = selectedMsgIds.has(msg.id);
                      const shouldAnimateEntrance = !disableChatMotion && idx >= animateFromIdx;

                      return (
                        <motion.div
                          key={msg.id}
                          ref={(el) => {
                            if (el) messageNodeRefs.current.set(msg.id, el);
                            else messageNodeRefs.current.delete(msg.id);
                          }}
                          layout={disableChatMotion ? false : 'position'}
                          initial={
                            shouldAnimateEntrance
                              ? subtleChatMotion
                                ? { opacity: 0, y: 6, scale: 0.985 }
                                : { opacity: 0, x: isOwn ? 18 : -18, y: 10, scale: 0.95 }
                              : false
                          }
                          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                          exit={
                            disableChatMotion
                              ? { opacity: 0 }
                              : { opacity: 0, scale: 0.95, y: -4, transition: { duration: 0.16 } }
                          }
                          transition={
                            disableChatMotion
                              ? { duration: 0 }
                              : subtleChatMotion
                                ? { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
                                : {
                                    type: 'spring',
                                    stiffness: 430,
                                    damping: 32,
                                    mass: 0.72,
                                    opacity: { duration: 0.2, ease: 'easeOut' },
                                  }
                          }
                          style={{
                            transformOrigin: isOwn ? 'bottom right' : 'bottom left',
                          }}
                          className={`group flex items-end gap-2.5 rounded-2xl transition-colors ${
                            isOwn ? 'justify-end' : 'justify-start'
                          } ${isChecked ? 'bg-blue-500/10 p-1 -mx-1' : ''} ${
                            isActiveSearchMatch
                              ? 'bg-[#0866FF]/15 ring-2 ring-[#0866FF] p-1.5 -mx-1.5'
                              : isSearchMatch
                                ? 'bg-amber-300/20 dark:bg-amber-400/15 p-1 -mx-1'
                                : ''
                          }`}
                        >
                          {selectMode && !msg.deletedAt && (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setSelectedMsgIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(msg.id)) next.delete(msg.id);
                                  else next.add(msg.id);
                                  return next;
                                })
                              }
                              className="mb-3 rounded border-slate-300 text-[#4338CA] cursor-pointer"
                            />
                          )}
                          {!isOwn && (
                            <UserAvatar
                              name={msg.senderDisplayName || 'Member'}
                              avatarUrl={msg.senderAvatarUrl}
                              size="xs"
                            />
                          )}
                          <div
                            className={`max-w-[84%] sm:max-w-[70%] space-y-1 ${
                              isOwn ? 'items-end' : 'items-start'
                            } flex flex-col relative`}
                          >
                            {!isOwn && activeConversation.type !== 'direct' && (
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 px-1">
                                {msg.senderDisplayName || 'Former member'}
                              </span>
                            )}

                            <AnimatePresence>
                              {reactingMsgId === msg.id && (
                                <motion.div
                                  initial={disableChatMotion ? false : { opacity: 0, scale: 0.85, y: 6 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={disableChatMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 4 }}
                                  transition={{ type: 'spring', stiffness: 520, damping: 30 }}
                                  style={{
                                    transformOrigin: isOwn ? 'bottom right' : 'bottom left',
                                  }}
                                  className="flex items-center gap-1 px-2 py-1 rounded-full bg-white dark:bg-[#18181D] border border-slate-200 dark:border-white/15 shadow-lg z-10"
                                >
                                  {QUICK_REACTIONS.map((em) => (
                                    <motion.button
                                      key={em}
                                      type="button"
                                      whileHover={disableChatMotion ? undefined : { scale: 1.22 }}
                                      whileTap={disableChatMotion ? undefined : { scale: 0.9 }}
                                      onClick={() => void handleReactMessage(msg.id, em)}
                                      className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-base cursor-pointer"
                                    >
                                      {em}
                                    </motion.button>
                                  ))}
                                </motion.div>
                              )}
                            </AnimatePresence>

                        <div className="flex items-center gap-1.5">
                          {isOwn && !msg.deletedAt && (
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setReactingMsgId((cur) => (cur === msg.id ? null : msg.id))
                                }
                                title="React"
                                className="p-1 rounded text-slate-400 hover:text-amber-500 cursor-pointer"
                              >
                                <Smile className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleStar(msg.id)}
                                title={msg.isStarred ? 'Unstar' : 'Star message'}
                                className={`p-1 rounded cursor-pointer ${
                                  msg.isStarred
                                    ? 'text-amber-500'
                                    : 'text-slate-400 hover:text-amber-500'
                                }`}
                              >
                                <Star className={`w-3.5 h-3.5 ${msg.isStarred ? 'fill-amber-500' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePinMessage(msg.id)}
                                title="Pin message"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopyMessage(msg)}
                                title="Copy"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setReplyingTo(msg)}
                                title="Reply"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setVideoReplyTarget(msg)}
                                title="Record video reply or reaction"
                                className="p-1 rounded text-slate-400 hover:text-[#0866FF] cursor-pointer"
                              >
                                <Video className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setForwardingMessage(msg)}
                                title="Forward"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Forward className="w-3.5 h-3.5" />
                              </button>
                              {!msg.attachmentUrl &&
                                !msg.locationLabel &&
                                !msg.poll &&
                                !contactCard &&
                                !msg.richCardJson && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMessage(msg);
                                    setReplyingTo(null);
                                    setDraft(getMessagePlaintext(msg));
                                  }}
                                  title="Edit"
                                  className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void onDeleteMessage(msg.id)}
                                title="Delete for everyone"
                                className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          <div
                            onContextMenu={(e) => {
                              if (msg.deletedAt) return;
                              e.preventDefault();
                              setContextMenu({
                                msg,
                                x: Math.min(e.clientX, window.innerWidth - 220),
                                y: Math.min(e.clientY, window.innerHeight - 360),
                              });
                            }}
                            onTouchStart={(e) => {
                              if (msg.deletedAt) return;
                              const touch = e.touches[0];
                              if (!touch) return;
                              const cx = touch.clientX;
                              const cy = touch.clientY;
                              longPressTimerRef.current = window.setTimeout(() => {
                                setContextMenu({
                                  msg,
                                  x: Math.min(cx, window.innerWidth - 220),
                                  y: Math.min(cy, window.innerHeight - 360),
                                });
                              }, 500);
                            }}
                            onTouchEnd={() => {
                              if (longPressTimerRef.current) {
                                window.clearTimeout(longPressTimerRef.current);
                                longPressTimerRef.current = null;
                              }
                            }}
                            onTouchMove={() => {
                              if (longPressTimerRef.current) {
                                window.clearTimeout(longPressTimerRef.current);
                                longPressTimerRef.current = null;
                              }
                            }}
                            className={`dc-chat-bubble rounded-2xl px-4 py-2.5 text-sm leading-relaxed space-y-2 transition-shadow ${
                              msg.deletedAt
                                ? 'bg-[#F4F3EF] dark:bg-[#18181D] text-[#525763] dark:text-[#A1A1AA] italic border border-[#DFDDD5] dark:border-[#27272A]'
                                : isOwn
                                  ? 'bg-gradient-to-br from-[#0866FF] to-[#6428E8] text-white rounded-br-sm shadow-xs'
                                  : 'bg-[#FFFFFF] dark:bg-[#18181D] text-[#111318] dark:text-[#F4F4F5] border border-[#DFDDD5] dark:border-[#27272A] rounded-bl-sm'
                            }`}
                          >
                            {msg.deletedAt ? (
                              <p className="text-xs">This message was deleted.</p>
                            ) : (
                              <>
                                {msg.forwardedFromId && (
                                  <p className={`text-[10px] italic flex items-center gap-1 ${isOwn ? 'text-blue-100' : 'text-[#525763] dark:text-[#A1A1AA]'}`}>
                                    <Forward className="w-3 h-3" /> Forwarded
                                  </p>
                                )}

                                {repliedMsg && (
                                  <div
                                    className={`px-2.5 py-1.5 rounded-lg text-xs border ${
                                      isOwn
                                        ? 'bg-white/10 border-white/20 text-blue-50'
                                        : 'bg-slate-50 dark:bg-[#09090B] border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <p className="font-semibold text-[11px]">
                                      {repliedMsg.senderDisplayName || 'Message'}
                                    </p>
                                    <p className="truncate max-w-[220px]">
                                      {getMessagePlaintext(repliedMsg)}
                                    </p>
                                  </div>
                                )}

                                {/* Interactive Poll Card */}
                                {msg.poll && (
                                  <div className="min-w-[240px] sm:min-w-[270px] space-y-2">
                                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold opacity-90">
                                      <span className="inline-flex items-center gap-1.5">
                                        <BarChart3 className="w-3.5 h-3.5" />
                                        Poll ·{' '}
                                        {msg.poll.allowMultiple
                                          ? 'Multiple choice'
                                          : 'Single choice'}
                                      </span>
                                      {msg.poll.isClosed && (
                                        <span
                                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                            isOwn
                                              ? 'bg-white/20 text-white'
                                              : 'bg-slate-200 dark:bg-white/15 text-slate-700 dark:text-slate-200'
                                          }`}
                                        >
                                          Closed
                                        </span>
                                      )}
                                    </div>
                                    <p className="font-semibold text-sm">{msg.poll.question}</p>
                                    <div className="space-y-1.5">
                                      {msg.poll.options.map((opt) => {
                                        const pct =
                                          msg.poll!.totalVotes > 0
                                            ? Math.round((opt.votesCount / msg.poll!.totalVotes) * 100)
                                            : 0;
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            disabled={Boolean(msg.poll?.isClosed)}
                                            onClick={() => void handleVotePoll(msg.poll!.id, opt.id)}
                                            className={`w-full text-left rounded-lg px-2.5 py-2 text-xs border transition-colors ${
                                              msg.poll?.isClosed
                                                ? 'cursor-default opacity-90'
                                                : 'cursor-pointer'
                                            } ${
                                              opt.votedByMe
                                                ? isOwn
                                                  ? 'bg-white/25 border-white/50 text-white'
                                                  : 'bg-blue-50 dark:bg-blue-950/60 border-[#0866FF] text-[#111115] dark:text-white'
                                                : isOwn
                                                  ? 'bg-white/10 border-white/20 text-white hover:bg-white/20'
                                                  : 'bg-slate-50 dark:bg-[#09090B] border-[#DFDDD5] dark:border-[#27272A] hover:border-[#0866FF]'
                                            }`}
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="font-medium truncate">
                                                {opt.votedByMe ? '✓ ' : ''}
                                                {opt.label}
                                              </span>
                                              <span className="font-mono text-[10px] shrink-0">
                                                {opt.votesCount} ({pct}%)
                                              </span>
                                            </div>
                                            <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/15 overflow-hidden">
                                              <div
                                                className={`h-full rounded-full transition-all ${
                                                  isOwn ? 'bg-cyan-300' : 'bg-[#0866FF]'
                                                }`}
                                                style={{ width: `${pct}%` }}
                                              />
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                    <div className="flex items-center justify-between gap-2 pt-0.5">
                                      <p className="text-[10px] opacity-80">
                                        {msg.poll.totalVotes} total vote
                                        {msg.poll.totalVotes === 1 ? '' : 's'}
                                        {msg.poll.isClosed ? ' · Final results' : ''}
                                      </p>
                                      {!msg.poll.isClosed &&
                                        (msg.poll.creatorId === currentUser.id ||
                                          msg.senderId === currentUser.id ||
                                          isGroupAdmin) && (
                                          <button
                                            type="button"
                                            disabled={closingPollId === msg.poll.id}
                                            onClick={() => void handleClosePoll(msg.poll!.id)}
                                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                                              isOwn
                                                ? 'bg-white/20 hover:bg-white/30 text-white'
                                                : 'bg-slate-200 dark:bg-white/10 text-[#111115] dark:text-white hover:bg-rose-500 hover:text-white'
                                            }`}
                                          >
                                            {closingPollId === msg.poll.id
                                              ? 'Closing...'
                                              : 'Close Voting'}
                                          </button>
                                        )}
                                    </div>
                                  </div>
                                )}

                                {/* Shared Contact Card with Save Contact */}
                                {contactCard && (
                                  <ContactMessageCard
                                    contactCard={contactCard}
                                    isOwn={isOwn}
                                    onOpenProfile={onOpenProfile}
                                    onToast={showToast}
                                  />
                                )}

                                {/* Live or Static Location Card */}
                                {msg.locationLabel && (
                                  <LocationMessageCard
                                    msg={msg}
                                    isOwn={isOwn}
                                    onStopLiveLocation={handleStopLiveLocation}
                                  />
                                )}

                                {/* Structured Rich Card (Event, Link, Note, GIF, Sticker, QR, Checklist, Reminder, Announcement) */}
                                {msg.richCardJson && (
                                  <RichAttachmentCard
                                    messageId={msg.id}
                                    richCardJson={msg.richCardJson}
                                    isOwn={isOwn}
                                    onToggleChecklistItem={handleToggleChecklistItem}
                                    onToast={showToast}
                                  />
                                )}

                                {msg.attachmentUrl && (
                                  <AttachmentView
                                    url={msg.attachmentUrl}
                                    name={msg.attachmentName || 'Attachment'}
                                    mime={msg.attachmentMime}
                                    size={msg.attachmentSize}
                                    isOwn={isOwn}
                                    conversationId={msg.conversationId}
                                    keyVersion={msg.keyVersion}
                                    encrypted={Boolean(msg.attachmentEncrypted)}
                                    iv={msg.attachmentIv}
                                    channelKey={getChannelKey(msg.conversationId, msg.keyVersion)}
                                  />
                                )}

                                {msg.isEncrypted ? (
                                  msg.decryptionError ? (
                                    <p className="text-xs italic opacity-85 flex items-center gap-1.5">
                                      <Lock className="w-3.5 h-3.5 shrink-0" />
                                      Encrypted message — restore your E2EE key backup in Privacy & Security or sync channel keys.
                                    </p>
                                  ) : msg.decryptedBody &&
                                    !msg.locationLabel &&
                                    !contactCard &&
                                    !msg.richCardJson ? (
                                    <>
                                      {isSearchMatch && searchLower ? (
                                        <p className="whitespace-pre-wrap break-words">
                                          {(() => {
                                            const text = msg.decryptedBody;
                                            const q = inChatSearchQuery.trim();
                                            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                                            const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
                                            return parts.map((part, pIdx) =>
                                              part.toLowerCase() === q.toLowerCase() ? (
                                                <mark
                                                  key={pIdx}
                                                  className={`rounded px-0.5 font-semibold ${
                                                    isOwn
                                                      ? 'bg-amber-300 text-[#07152F]'
                                                      : 'bg-amber-200 dark:bg-amber-400/40 text-[#07152F] dark:text-white'
                                                  }`}
                                                >
                                                  {part}
                                                </mark>
                                              ) : (
                                                <React.Fragment key={pIdx}>{part}</React.Fragment>
                                              ),
                                            );
                                          })()}
                                        </p>
                                      ) : (
                                        <FormattedMessageText text={msg.decryptedBody} />
                                      )}
                                      <SpotifyEmbedCard
                                        text={msg.decryptedBody}
                                        compact
                                        onDarkBubble={isOwn}
                                      />
                                    </>
                                  ) : null
                                ) : (
                                  msg.body &&
                                  !msg.locationLabel &&
                                  !msg.poll &&
                                  !contactCard &&
                                  !msg.richCardJson && (
                                    <>
                                      {isSearchMatch && searchLower ? (
                                        <p className="whitespace-pre-wrap break-words">
                                          {(() => {
                                            const text = msg.body;
                                            const q = inChatSearchQuery.trim();
                                            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                                            const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
                                            return parts.map((part, pIdx) =>
                                              part.toLowerCase() === q.toLowerCase() ? (
                                                <mark
                                                  key={pIdx}
                                                  className={`rounded px-0.5 font-semibold ${
                                                    isOwn
                                                      ? 'bg-amber-300 text-[#07152F]'
                                                      : 'bg-amber-200 dark:bg-amber-400/40 text-[#07152F] dark:text-white'
                                                  }`}
                                                >
                                                  {part}
                                                </mark>
                                              ) : (
                                                <React.Fragment key={pIdx}>{part}</React.Fragment>
                                              ),
                                            );
                                          })()}
                                        </p>
                                      ) : (
                                        <FormattedMessageText text={msg.body} />
                                      )}
                                      <SpotifyEmbedCard
                                        text={msg.body}
                                        compact
                                        onDarkBubble={isOwn}
                                      />
                                    </>
                                  )
                                )}

                                {translatedByMsgId[msg.id] && (
                                  <div
                                    className={`pt-1.5 border-t text-xs space-y-1 ${
                                      isOwn
                                        ? 'border-white/25 text-cyan-100'
                                        : 'border-[#DFDDD5] dark:border-[#27272A] text-[#4338CA] dark:text-cyan-300'
                                    }`}
                                  >
                                    <p className="whitespace-pre-wrap">{translatedByMsgId[msg.id]}</p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setTranslatedByMsgId((prev) => {
                                          const copy = { ...prev };
                                          delete copy[msg.id];
                                          return copy;
                                        })
                                      }
                                      className="text-[10px] underline opacity-80 hover:opacity-100 cursor-pointer"
                                    >
                                      Hide translation
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>

                          {!isOwn && !msg.deletedAt && (
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setReactingMsgId((cur) => (cur === msg.id ? null : msg.id))
                                }
                                title="React"
                                className="p-1 rounded text-slate-400 hover:text-amber-500 cursor-pointer"
                              >
                                <Smile className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleStar(msg.id)}
                                title={msg.isStarred ? 'Unstar' : 'Star message'}
                                className={`p-1 rounded cursor-pointer ${
                                  msg.isStarred
                                    ? 'text-amber-500'
                                    : 'text-slate-400 hover:text-amber-500'
                                }`}
                              >
                                <Star className={`w-3.5 h-3.5 ${msg.isStarred ? 'fill-amber-500' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleTranslateMessage(msg)}
                                disabled={translatingMsgId === msg.id}
                                title={`Deep Translate (${chatTranslateLang.toUpperCase()})`}
                                className="p-1 rounded text-slate-400 hover:text-cyan-500 cursor-pointer"
                              >
                                <Languages className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void speakText(getMessagePlaintext(msg))}
                                title="Read aloud (Deep Accessibility TTS)"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveToDeepMemory(msg)}
                                title="Save to Deep Memory"
                                className="p-1 rounded text-slate-400 hover:text-purple-500 cursor-pointer"
                              >
                                <BookmarkPlus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopyMessage(msg)}
                                title="Copy"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setReplyingTo(msg)}
                                title="Reply"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setVideoReplyTarget(msg)}
                                title="Record video reply or reaction"
                                className="p-1 rounded text-slate-400 hover:text-[#0866FF] cursor-pointer"
                              >
                                <Video className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setForwardingMessage(msg)}
                                title="Forward"
                                className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                              >
                                <Forward className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Reactions Display */}
                        {msg.reactions && msg.reactions.length > 0 && !msg.deletedAt && (
                          <div className="flex flex-wrap items-center gap-1 px-1">
                            <AnimatePresence initial={false}>
                              {msg.reactions.map((r) => (
                                <motion.button
                                  key={r.emoji}
                                  layout={!disableChatMotion}
                                  initial={disableChatMotion ? false : { opacity: 0, scale: 0.7 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={disableChatMotion ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                                  whileTap={disableChatMotion ? undefined : { scale: 0.88 }}
                                  transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                                  type="button"
                                  onClick={() => void handleReactMessage(msg.id, r.emoji)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border cursor-pointer ${
                                    r.reactedByMe
                                      ? 'bg-blue-50 dark:bg-blue-950/60 border-[#4338CA] text-[#111115] dark:text-white'
                                      : 'bg-white dark:bg-[#18181D] border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  <span>{r.emoji}</span>
                                  <span className="text-[10px] font-mono">{r.count}</span>
                                </motion.button>
                              ))}
                            </AnimatePresence>
                          </div>
                        )}

                        <div className="flex items-center gap-1.5 px-1 text-[11px] font-mono text-slate-400 tabular-nums">
                          {msg.isStarred && !msg.deletedAt && (
                            <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                          )}
                          {msg.isEncrypted && !msg.deletedAt && (
                            <span
                              title={`End-to-end encrypted (${msg.encryptionAlgorithm || 'AES-GCM-256'}, key v${msg.keyVersion || 1})`}
                              className="inline-flex items-center text-emerald-600 dark:text-emerald-400"
                            >
                              <Lock className="w-3 h-3" />
                            </span>
                          )}
                          <span>
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {msg.editedAt && !msg.deletedAt && (
                            <span className="font-sans text-[10px] italic">(edited)</span>
                          )}
                          {isOwn && !msg.deletedAt && (
                            <span
                              className="inline-flex items-center gap-0.5"
                              title={readByPeer ? 'Read' : 'Delivered'}
                            >
                              {readByPeer ? (
                                <>
                                  <CheckCheck className="w-3.5 h-3.5 text-[#4338CA] dark:text-blue-400" />
                                  <span className="font-sans text-[10px] text-[#4338CA] dark:text-blue-400">
                                    Read
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5 text-slate-400" />
                                  <span className="font-sans text-[10px] text-slate-400">
                                    Delivered
                                  </span>
                                </>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                        </motion.div>
                      );
                    });
                  })()}
                </AnimatePresence>
              )}

              <AnimatePresence>
                {typingIndicatorText && (
                  <motion.div
                    key="typing-indicator"
                    initial={disableChatMotion ? false : { opacity: 0, y: 10, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={disableChatMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.94 }}
                    transition={
                      disableChatMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 420, damping: 30 }
                    }
                    className="flex items-center gap-2 px-1 py-1"
                  >
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/10 shadow-xs">
                      <span className="flex items-center gap-1" aria-hidden="true">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0866FF] animate-bounce [animation-delay:0ms]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#6428E8] animate-bounce [animation-delay:150ms]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0866FF] animate-bounce [animation-delay:300ms]" />
                      </span>
                      <span className="text-xs font-medium text-[#111115] dark:text-slate-200">
                        {typingIndicatorText}
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <div ref={messagesEndRef} />
            </div>

            {/* Deep AI Messaging Assistant Bar */}
            {showAiBar && (
              <AIMessagingHelperBar
                draft={draft}
                recentTranscript={messages
                  .slice(-15)
                  .filter((m) => !m.deletedAt)
                  .map((m) => `${m.senderDisplayName || 'Member'}: ${getMessagePlaintext(m)}`)
                  .join('\n')}
                onApplyDraft={(text) => setDraft(text)}
                onClose={() => setShowAiBar(false)}
              />
            )}

            {/* WhatsApp-Inspired Deep Connect Message Composer */}
            <div className="px-3 py-2.5 sm:px-4 sm:py-3 bg-white dark:bg-[#111115] border-t border-slate-200 dark:border-white/10 shrink-0 space-y-2 relative">
              {/* Smart Formatting & Tools Strip (Bold, Italic, Underline, Lists, Schedule, Deep AI, Spotify, Dictate, Translate) */}
              <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
                <div className="flex items-center gap-1 shrink-0">
                  <div className="flex items-center gap-0.5 pr-1.5 mr-1 border-r border-slate-200 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => applyComposerFormat('bold')}
                      title="Bold (**text**)"
                      className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyComposerFormat('italic')}
                      title="Italic (*text*)"
                      className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyComposerFormat('underline')}
                      title="Underline (__text__)"
                      className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Underline className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyComposerFormat('bullet')}
                      title="Bullet list"
                      className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyComposerFormat('numbered')}
                      title="Numbered list"
                      className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScheduleModal(true)}
                    title="Schedule message or view pending queue"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-[#0866FF]/10 text-[#0866FF] dark:text-blue-300 hover:bg-[#0866FF]/20 transition-colors cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStickerModal(true)}
                    title="Open sticker packs"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-pink-500/10 text-pink-600 dark:text-pink-300 hover:bg-pink-500/20 transition-colors cursor-pointer"
                  >
                    Stickers
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAiBar((v) => !v)}
                    title="Deep AI Messaging Assistant"
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      showAiBar
                        ? 'bg-[#6428E8] text-white'
                        : 'bg-[#6428E8]/10 text-[#6428E8] dark:text-purple-300 hover:bg-[#6428E8]/20'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Deep AI
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openMusicBrowser({
                        contextLabel: activeMeta.title,
                        onAttach: (item) => {
                          const formatted = formatSpotifyAttachmentMessage(item);
                          if (activeConversationId && e2eeReady) {
                            void onSendMessage(activeConversationId, formatted, null, {
                              replyToMessageId: replyingTo?.id ?? null,
                            }).then(() => setReplyingTo(null));
                          } else {
                            setDraft((prev) =>
                              prev.trim() ? `${prev.trim()}\n${formatted}` : formatted,
                            );
                          }
                        },
                      })
                    }
                    title="Browse & attach Spotify playlist or track"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                  >
                    <Music2 className="w-3.5 h-3.5" />
                    Spotify
                  </button>
                  {isSpeechRecognitionSupported() && (
                    <button
                      type="button"
                      onClick={handleToggleDictation}
                      title={
                        dictating ? 'Stop speech-to-text dictation' : 'Speech-to-text dictate'
                      }
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        dictating
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/15'
                      }`}
                    >
                      {dictating ? 'Listening...' : 'Dictate'}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={chatTranslateLang}
                    onChange={(e) => setChatTranslateLang(e.target.value)}
                    aria-label="Deep Translate target language"
                    title="Deep Translate target language"
                    className="px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200"
                  >
                    {TRANSLATE_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.code.toUpperCase()} · {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live Link Preview Pill when typing a URL */}
              {detectedDraftLink && (
                <div className="px-3 py-1.5 rounded-xl bg-[#0866FF]/10 border border-[#0866FF]/20 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Globe className="w-3.5 h-3.5 text-[#0866FF] shrink-0" />
                    <span className="font-semibold text-[#111115] dark:text-white truncate">
                      {detectedDraftLink.domain}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {detectedDraftLink.url}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleShareRichCard({
                        kind: 'link',
                        url: detectedDraftLink.url,
                        domain: detectedDraftLink.domain,
                        title: detectedDraftLink.domain,
                      }).then(() => handleDraftChange(''))
                    }
                    className="px-2 py-0.5 rounded-md bg-[#0866FF] text-white text-[10px] font-semibold cursor-pointer shrink-0"
                  >
                    Send as Card
                  </button>
                </div>
              )}

              {/* Group @mention Autocomplete Popup */}
              {mentionMatch && (
                <div className="absolute bottom-[calc(100%+8px)] left-4 right-4 sm:right-auto sm:w-72 z-30 rounded-xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/15 shadow-xl overflow-hidden">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 dark:border-white/10">
                    Mention group member
                  </div>
                  {mentionMatch.candidates.map((mem) => (
                    <button
                      key={mem.id}
                      type="button"
                      onClick={() => handleInsertMention(mem.username)}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/10 text-left cursor-pointer"
                    >
                      <UserAvatar name={mem.displayName} avatarUrl={mem.avatarUrl} size="xs" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                          {mem.displayName}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">@{mem.username}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Error Banner with Retry Action */}
              {sendError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
                  <span className="truncate">{sendError}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {lastFailedSend && (
                      <button
                        type="button"
                        onClick={() =>
                          void executeSendPayload(lastFailedSend.body, lastFailedSend.file)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSendError(null);
                        setLastFailedSend(null);
                      }}
                      className="p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Live Upload Progress Indicator */}
              {uploadProgress !== null && (
                <div className="px-3 py-2 rounded-xl bg-[#0866FF]/10 border border-[#0866FF]/25 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#111115] dark:text-blue-200">
                    <span>Encrypting & uploading attachment...</span>
                    <span className="font-mono tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8] transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Reply / Edit Context Banner */}
              {(replyingTo || editingMessage) && (
                <div className="px-3 py-2 rounded-xl bg-[#0866FF]/10 border border-[#0866FF]/25 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0866FF] dark:text-blue-300">
                      {editingMessage
                        ? 'Editing message'
                        : `Replying to ${replyingTo?.senderDisplayName || 'message'}`}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 truncate">
                      {getMessagePlaintext((editingMessage || replyingTo)!)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingTo(null);
                      setEditingMessage(null);
                      if (editingMessage) setDraft('');
                    }}
                    className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Staged File Preview Banner */}
              {selectedFile && (
                <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/15 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {filePreviewUrl ? (
                      <img
                        src={filePreviewUrl}
                        alt={selectedFile.name}
                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-white/15 shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-lg bg-[#0866FF]/15 text-[#0866FF] dark:text-blue-300 flex items-center justify-center shrink-0">
                        <Paperclip className="w-4 h-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-[#111115] dark:text-white font-semibold">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatFileSize(selectedFile.size)} · Ready to encrypt & send
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                      if (mediaInputRef.current) mediaInputRef.current.value = '';
                      if (docInputRef.current) docInputRef.current.value = '';
                      if (audioInputRef.current) audioInputRef.current.value = '';
                    }}
                    className="p-1 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Attachment (+) Popup Grid Menu */}
              {showAttachMenu && (
                <AttachmentPopupMenu
                  isGroup={activeConversation.type !== 'direct'}
                  onSelect={handleAttachmentAction}
                  onClose={() => setShowAttachMenu(false)}
                />
              )}

              {/* Emoji Picker Popup */}
              {showEmojiPicker && (
                <div className="absolute bottom-[calc(100%+10px)] right-4 sm:right-24 z-30 p-3 rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/15 shadow-2xl grid grid-cols-8 gap-1.5">
                  {COMMON_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        handleDraftChange(draft + emoji);
                        textareaRef.current?.focus();
                      }}
                      className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#0866FF]/10 text-lg cursor-pointer transition-transform hover:scale-110"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              {/* Hidden Categorized File Inputs */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/mp4,video/webm,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                className="hidden"
                onChange={(e) => handleSelectValidatedFile(e.target.files?.[0] ?? null, 'any')}
              />
              <input
                ref={mediaInputRef}
                type="file"
                accept="image/*,video/mp4,video/webm,video/quicktime"
                className="hidden"
                onChange={(e) => handleSelectValidatedFile(e.target.files?.[0] ?? null, 'media')}
              />
              <input
                ref={docInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                className="hidden"
                onChange={(e) => handleSelectValidatedFile(e.target.files?.[0] ?? null, 'document')}
              />
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
                className="hidden"
                onChange={(e) => handleSelectValidatedFile(e.target.files?.[0] ?? null, 'audio')}
              />

              {/* Inline Staged Video Reply / Reaction Preview Bar */}
              {stagedVideoReply && (
                <div className="mb-2.5 p-2.5 rounded-2xl border border-[#0866FF]/30 bg-blue-50/70 dark:bg-[#0866FF]/10 flex items-center gap-3">
                  <div className="relative w-14 h-14 rounded-full overflow-hidden bg-black ring-2 ring-[#0866FF]/50 shrink-0">
                    <video
                      src={stagedVideoReply.previewUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                    {stagedVideoReply.payload.kind === 'video_reaction' && (
                      <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-white dark:bg-[#1E1E24] flex items-center justify-center text-[11px] shadow">
                        {stagedVideoReply.payload.reactionEmoji}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#0866FF] dark:text-blue-300">
                        {stagedVideoReply.payload.kind === 'video_reaction'
                          ? `${stagedVideoReply.payload.reactionEmoji} Video Reaction`
                          : 'Video Reply'}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        to {stagedVideoReply.target.senderDisplayName || 'message'} ·{' '}
                        {stagedVideoReply.payload.durationSec}s
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={160}
                      value={stagedVideoReply.payload.caption}
                      onChange={(e) =>
                        setStagedVideoReply((prev) =>
                          prev
                            ? {
                                ...prev,
                                payload: { ...prev.payload, caption: e.target.value },
                              }
                            : null,
                        )
                      }
                      placeholder="Add an optional caption before sending..."
                      className="w-full px-2.5 py-1 text-xs rounded-lg border border-[#0866FF]/25 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white focus:outline-none focus:ring-1 focus:ring-[#0866FF]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        const t = stagedVideoReply.target;
                        handleDiscardStagedVideoReply();
                        setVideoReplyTarget(t);
                      }}
                      title="Re-record video reply"
                      className="p-2 rounded-full text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={handleDiscardStagedVideoReply}
                      title="Discard video reply"
                      className="p-2 rounded-full text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        const { target, payload } = stagedVideoReply;
                        void handleSendVideoReply(target, payload)
                          .then(() => handleDiscardStagedVideoReply())
                          .catch(() => {});
                      }}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-gradient-to-r from-[#0866FF] to-[#6428E8] text-white text-xs font-semibold shadow-sm hover:brightness-110 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </div>
              )}

              {/* Voice Note Live Waveform Recorder / Post-Record Playback Scrubber */}
              <AnimatePresence mode="wait">
                {recordingVoice || stagedVoiceNote ? (
                  <VoiceNoteRecorderBar
                    key={recordingVoice ? 'voice-recording' : 'voice-preview'}
                    mode={recordingVoice ? 'recording' : 'preview'}
                    recordSeconds={recordSeconds}
                    liveLevels={liveVoiceLevels}
                    stagedNote={stagedVoiceNote}
                    sending={sending}
                    onStopRecording={handleStopVoiceRecord}
                    onCancel={handleDiscardVoiceNote}
                    onReRecord={handleReRecordVoiceNote}
                    onSend={(note) => void handleSendStagedVoiceNote(note)}
                  />
                ) : (
                  /* Main Composer Row: [ + ] [ Type a message... ] [ GIF ] [ Emoji ] [ Microphone ] [ Send ] */
                  <form
                    onSubmit={handleSubmitMessage}
                    className="flex items-end gap-1.5 sm:gap-2"
                  >
                    {/* [ + ] Attachment Menu Trigger */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowEmojiPicker(false);
                        setShowAttachMenu((v) => !v);
                      }}
                      aria-label="Open attachment menu"
                      aria-expanded={showAttachMenu}
                      title="Attach media, scanner, video notes, GIFs, stickers, QR, checklists, reminders, location, contact, or polls"
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                        showAttachMenu
                          ? 'bg-[#0866FF] text-white rotate-45 shadow-md shadow-[#0866FF]/30'
                          : 'bg-slate-100 dark:bg-white/10 text-[#111115] dark:text-white hover:bg-[#0866FF] hover:text-white'
                      }`}
                    >
                      <Plus className="w-5 h-5" />
                    </button>

                    {/* Center Auto-Expanding Message Input + [ GIF ] + [ Emoji ] */}
                    <div className="flex-1 min-w-0 flex items-end gap-1 rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.06] focus-within:bg-white dark:focus-within:bg-[#0B1F42] focus-within:border-[#0866FF] focus-within:ring-2 focus-within:ring-[#0866FF]/20 px-3 py-1.5 transition-all">
                      <textarea
                        ref={textareaRef}
                        rows={1}
                        value={draft}
                        onChange={(e) => handleDraftChange(e.target.value)}
                        onKeyDown={handleComposerKeyDown}
                        onPaste={handleComposerPaste}
                        placeholder={
                          !e2eeReady
                            ? 'Initializing encryption keys...'
                            : editingMessage
                              ? 'Edit message...'
                              : 'Type a message...'
                        }
                        disabled={!e2eeReady}
                        className="flex-1 min-w-0 max-h-36 py-1.5 bg-transparent text-sm text-[#111115] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:outline-none resize-none leading-relaxed disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          setShowEmojiPicker(false);
                          setShowGifModal(true);
                        }}
                        aria-label="Search GIFs"
                        title="Send a GIF"
                        className="px-2 py-1 mb-0.5 rounded-lg text-[10px] font-extrabold tracking-wider border border-slate-300 dark:border-white/20 text-[#111115] dark:text-white hover:border-[#6428E8] hover:text-[#6428E8] dark:hover:text-purple-300 transition-colors cursor-pointer shrink-0"
                      >
                        GIF
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          setShowEmojiPicker((v) => !v);
                        }}
                        aria-label="Insert emoji"
                        title="Insert emoji"
                        className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 mb-0.5 ${
                          showEmojiPicker
                            ? 'bg-[#0866FF]/15 text-[#0866FF]'
                            : 'text-slate-500 dark:text-slate-300 hover:text-[#0866FF] hover:bg-slate-200/70 dark:hover:bg-white/10'
                        }`}
                      >
                        <Smile className="w-5 h-5" />
                      </button>
                    </div>

                    {/* [ 🎤 ] Voice Message Microphone */}
                    <button
                      type="button"
                      onClick={handleStartVoiceRecord}
                      aria-label="Record voice message"
                      title="Record voice note with live waveform"
                      className="h-10 w-10 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 bg-slate-100 dark:bg-white/10 text-[#111115] dark:text-white hover:bg-[#6428E8] hover:text-white"
                    >
                      <Mic className="w-5 h-5" />
                    </button>

                    {/* [ ➤ ] Send Button (highlighted in Electric Blue when ready) */}
                    <button
                      type="submit"
                      disabled={sending || !e2eeReady || (!draft.trim() && !selectedFile)}
                      aria-label={editingMessage ? 'Save edited message' : 'Send message'}
                      title={editingMessage ? 'Save edit (Enter)' : 'Send message (Enter)'}
                      className={`h-10 rounded-full inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 text-sm font-semibold transition-all cursor-pointer shrink-0 ${
                        draft.trim() || selectedFile
                          ? 'bg-[#0866FF] hover:bg-[#0755D8] text-white shadow-md shadow-[#0866FF]/30 scale-100'
                          : 'bg-slate-200 dark:bg-white/10 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Send className="w-4 h-4" />
                      {(draft.trim() || selectedFile || editingMessage) && (
                        <span className="hidden sm:inline text-xs font-semibold">
                          {editingMessage ? 'Save' : 'Send'}
                        </span>
                      )}
                    </button>
                  </form>
                )}
              </AnimatePresence>
            </div>
            </>
            )}
          </>
        )}
      </section>

      {/* RIGHT DRAWER: CONVERSATION / GROUP DETAILS */}
      {showInfoDrawer && activeConversation && activeMeta && (
        <aside className="w-80 border-l border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] overflow-y-auto p-5 space-y-6 shrink-0">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white">
              {activeConversation.type === 'group' ? 'Group Details' : 'Contact Details'}
            </h3>
            <button
              type="button"
              onClick={() => setShowInfoDrawer(false)}
              aria-label="Close details panel"
              className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {drawerNotice && (
            <div className="p-3 rounded-lg bg-[#0866FF]/10 dark:bg-[#0866FF]/15 border border-[#0866FF]/25 dark:border-[#0866FF]/40 text-xs text-[#111318] dark:text-blue-100">
              {drawerNotice}
            </div>
          )}

          {/* Chat Controls: Media Gallery, Disappearing Messages, Wallpaper, Chat Lock & Export */}
          <div className="space-y-3 pb-4 border-b border-[#DFDDD5] dark:border-[#27272A]">
            <p className="text-xs font-semibold text-[#111318] dark:text-white">
              Chat Tools & Customization
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowMediaGallery(true)}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-[#E4E4E7] hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#0866FF] dark:text-[#60A5FA]" /> Media & Links
              </button>
              <button
                type="button"
                onClick={() => void handleExportChat()}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-[#E4E4E7] hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" /> Export Chat
              </button>
              <button
                type="button"
                onClick={() => setShowPollModal(true)}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-[#E4E4E7] hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
              >
                <BarChart3 className="w-3.5 h-3.5 text-[#6428E8] dark:text-[#A78BFA]" /> New Poll
              </button>
              <button
                type="button"
                onClick={() => setLockModalMode(activeConversation.isLocked ? 'remove' : 'lock')}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-[#E4E4E7] hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-[#6428E8] dark:text-[#A78BFA]" />
                {activeConversation.isLocked ? 'Remove Lock' : 'Lock Chat'}
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#525763] dark:text-[#A1A1AA] flex items-center gap-1">
                <Clock className="w-3 h-3" /> Disappearing Messages
              </label>
              <select
                value={String(activeConversation.disappearingTtlSec || 0)}
                onChange={(e) =>
                  void handleUpdateConvSetting({
                    disappearingTtlSec: Number(e.target.value) || null,
                  })
                }
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] px-2.5 py-1.5 text-xs text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
              >
                <option value="0">Off</option>
                <option value="86400">24 Hours</option>
                <option value="604800">7 Days</option>
                <option value="7776000">90 Days</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#525763] dark:text-[#A1A1AA] flex items-center gap-1">
                <Palette className="w-3 h-3" /> Chat Wallpaper
              </label>
              <select
                value={activeConversation.wallpaper || 'default'}
                onChange={(e) => void handleUpdateConvSetting({ wallpaper: e.target.value })}
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] px-2.5 py-1.5 text-xs text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
              >
                {CHAT_WALLPAPERS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeConversation.type === 'direct' && activeMeta.otherMember ? (
            <div className="space-y-5">
              <div className="flex flex-col items-center text-center space-y-2 pb-4 border-b border-[#DFDDD5] dark:border-[#27272A]">
                <UserAvatar
                  name={activeMeta.otherMember.displayName}
                  avatarUrl={activeMeta.otherMember.avatarUrl}
                  size="xl"
                  presence={activeMeta.otherMember.presenceStatus}
                  showPresence
                />
                <p className="font-display text-base font-bold text-[#111318] dark:text-white">
                  {activeMeta.otherMember.displayName}
                </p>
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                  @{activeMeta.otherMember.username} ·{' '}
                  <span className="capitalize">
                    {activeMeta.otherMember.presenceStatus}
                  </span>
                </p>
                {activeMeta.otherMember.bio && (
                  <p className="text-xs text-[#525763] dark:text-[#D4D4D8] leading-relaxed pt-1">
                    {activeMeta.otherMember.bio}
                  </p>
                )}
              </div>

              <div className="space-y-3 pb-4 border-b border-[#DFDDD5] dark:border-[#27272A]">
                <p className="text-xs font-semibold text-[#111318] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  End-to-End Encryption
                </p>
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                  Messages and attachments are encrypted client-side with{' '}
                  <span className="font-mono text-[11px] text-[#111318] dark:text-white">AES-256-GCM</span>{' '}
                  and wrapped with{' '}
                  <span className="font-mono text-[11px] text-[#111318] dark:text-white">RSA-OAEP-2048</span>{' '}
                  before storage.
                </p>
                <div className="space-y-1.5 text-[11px] bg-[#F4F3EF] dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] rounded-lg p-3">
                  <p className="text-[#525763] dark:text-[#A1A1AA]">
                    Active channel key:{' '}
                    <span className="font-mono font-semibold text-[#111318] dark:text-white tabular-nums">
                      v{activeConversation.e2eeKeyVersion || 1}
                    </span>
                  </p>
                  <p className="text-[#525763] dark:text-[#A1A1AA]">
                    Contact key fingerprint:
                  </p>
                  <p className="font-mono text-[10px] text-[#111318] dark:text-[#E4E4E7] break-all tabular-nums">
                    {activeMeta.otherMember.e2eeKeyFingerprint ||
                      'Waiting for contact to sign in & publish key'}
                  </p>
                  {myKeyFingerprint && (
                    <>
                      <p className="text-[#525763] dark:text-[#A1A1AA] pt-1">Your key fingerprint:</p>
                      <p className="font-mono text-[10px] text-[#111318] dark:text-[#E4E4E7] break-all tabular-nums">
                        {myKeyFingerprint}
                      </p>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  disabled={rotatingKey}
                  onClick={handleRotateKey}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${rotatingKey ? 'animate-spin' : ''}`} />
                  {rotatingKey ? 'Rotating Key...' : 'Rotate Channel Key'}
                </button>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#525763] dark:text-[#A1A1AA]">
                  Privacy & Safety Actions
                </p>
                <button
                  type="button"
                  onClick={() =>
                    handleBlockDirectPeer(
                      activeMeta.otherMember!.id,
                      activeMeta.otherMember!.displayName,
                    )
                  }
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-[#E4E4E7] hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
                >
                  <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  Block {activeMeta.otherMember.displayName}
                </button>
                <button
                  type="button"
                  onClick={() => setShowReportModal(true)}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-rose-200 dark:border-rose-800/60 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                >
                  <Flag className="w-4 h-4" />
                  Report User or Conversation
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Group Profile */}
              {isGroupAdmin ? (
                <form onSubmit={handleUpdateGroupProfile} className="space-y-3 pb-5 border-b border-[#DFDDD5] dark:border-[#27272A]">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={activeConversation.name || 'Group'}
                      avatarUrl={activeConversation.avatarUrl}
                      size="md"
                      isGroup
                    />
                    <div>
                      <input
                        ref={groupAvatarInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleGroupAvatarUpload(f);
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingGroupAvatar}
                        onClick={() => groupAvatarInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-[#E4E4E7] hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        {uploadingGroupAvatar ? 'Uploading...' : 'Change Group Photo'}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                      Group name
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={editGroupName}
                      onChange={(e) => setEditGroupName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                      Description
                    </label>
                    <textarea
                      rows={3}
                      value={editGroupDesc}
                      onChange={(e) => setEditGroupDesc(e.target.value)}
                      placeholder="Purpose of this group..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] text-[#111318] dark:text-white placeholder:text-[#525763]/70 dark:placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 rounded-lg cursor-pointer transition-opacity"
                  >
                    Save Group Profile
                  </button>
                </form>
              ) : (
                <div className="space-y-1.5 pb-5 border-b border-[#DFDDD5] dark:border-[#27272A]">
                  <p className="font-display text-base font-bold text-[#111318] dark:text-white">
                    {activeConversation.name}
                  </p>
                  <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                    {activeConversation.description || 'No description provided.'}
                  </p>
                </div>
              )}

              {/* Add Member */}
              {isGroupAdmin && (
                <div className="space-y-2 pb-5 border-b border-[#DFDDD5] dark:border-[#27272A]">
                  <label className="block text-xs font-semibold text-[#111318] dark:text-white">
                    Add member
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={addMemberUserId}
                      onChange={(e) => setAddMemberUserId(e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-2 text-xs rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] text-[#111318] dark:text-white"
                    >
                      <option value="">Select user...</option>
                      {availableContactsToAdd.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.displayName} (@{u.username})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!addMemberUserId}
                      onClick={handleAddMember}
                      className="px-3 py-2 rounded-lg bg-[#0866FF] hover:bg-[#0756D6] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Members List */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#111318] dark:text-white">
                  Members ({activeConversation.members.length})
                </p>
                <div className="space-y-2">
                  {activeConversation.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 py-1"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          name={m.displayName}
                          avatarUrl={m.avatarUrl}
                          size="xs"
                          presence={m.presenceStatus}
                          showPresence
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#111318] dark:text-white truncate">
                            {m.displayName}
                            {m.id === currentUser.id ? ' (You)' : ''}
                          </p>
                          <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] capitalize">
                            {m.role} · {m.presenceStatus}
                          </p>
                        </div>
                      </div>
                      {isGroupAdmin && m.id !== currentUser.id && m.role !== 'owner' && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleToggleMemberAdmin(m.id, m.role)}
                            title={m.role === 'admin' ? 'Demote admin' : 'Make group admin'}
                            className={`p-1.5 rounded-md cursor-pointer ${
                              m.role === 'admin'
                                ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50'
                                : 'text-[#525763] dark:text-[#A1A1AA] hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                            }`}
                          >
                            <Crown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.id)}
                            title="Remove member"
                            className="p-1.5 rounded-md text-[#525763] dark:text-[#A1A1AA] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pb-4 border-b border-[#DFDDD5] dark:border-[#27272A]">
                <p className="text-xs font-semibold text-[#111318] dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Group E2EE Key (v{activeConversation.e2eeKeyVersion || 1})
                </p>
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                  Shared channel AES-256-GCM key is wrapped individually for each member’s public key.
                </p>
                {isGroupAdmin && (
                  <button
                    type="button"
                    disabled={rotatingKey}
                    onClick={handleRotateKey}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-medium text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${rotatingKey ? 'animate-spin' : ''}`} />
                    {rotatingKey ? 'Rotating Group Key...' : 'Rotate Group Encryption Key'}
                  </button>
                )}
              </div>

              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowReportModal(true)}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111318] dark:text-[#E4E4E7] border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Report Group Activity
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveMember(currentUser.id)}
                  className="w-full px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                >
                  Leave Group
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* CREATE GROUP MODAL */}
      {showCreateGroup && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] dark:bg-[#111115] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                Create Group Chat
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateGroup(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {groupError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-800 dark:text-rose-200">
                {groupError}
              </div>
            )}

            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                  Group name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Product Engineering"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] text-[#111318] dark:text-white placeholder:text-[#525763]/70 dark:placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Release planning and team coordination"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] text-[#111318] dark:text-white placeholder:text-[#525763]/70 dark:placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                  Add initial members ({selectedMemberIds.length} selected)
                </label>
                <div className="max-h-44 overflow-y-auto border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/40 dark:bg-[#09090B] rounded-lg divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                  {directoryUsers.length === 0 ? (
                    <p className="p-3 text-xs text-[#525763] dark:text-[#A1A1AA]">
                      No other registered users yet. You can create the group now and invite members anytime.
                    </p>
                  ) : (
                    directoryUsers
                      .filter((u) => !u.isBlocked)
                      .map((u) => {
                        const checked = selectedMemberIds.includes(u.id);
                        return (
                          <label
                            key={u.id}
                            className="flex items-center gap-3 px-3 py-2 hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setSelectedMemberIds((prev) =>
                                  checked
                                    ? prev.filter((id) => id !== u.id)
                                    : [...prev, u.id],
                                );
                              }}
                              className="rounded border-slate-300 dark:border-[#27272A] accent-[#0866FF]"
                            />
                            <UserAvatar
                              name={u.displayName}
                              avatarUrl={u.avatarUrl}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[#111318] dark:text-white truncate">
                                {u.displayName}
                              </p>
                              <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] truncate">
                                @{u.username}
                              </p>
                            </div>
                          </label>
                        );
                      })
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#111318] dark:text-[#E4E4E7] border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={groupSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 rounded-lg disabled:opacity-60 cursor-pointer transition-opacity"
                >
                  {groupSubmitting ? 'Creating...' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REPORT MODAL */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] dark:bg-[#111115] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                Submit Safety Report
              </h3>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                  Reason
                </label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                >
                  <option>Harassment or abusive behavior</option>
                  <option>Spam or unwanted solicitation</option>
                  <option>Impersonation or deceptive identity</option>
                  <option>Malicious link or unsafe attachment</option>
                  <option>Other policy violation</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                  Additional details
                </label>
                <textarea
                  rows={4}
                  required
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Provide context for the moderation team..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#09090B] text-[#111318] dark:text-white placeholder:text-[#525763]/70 dark:placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#111318] dark:text-[#E4E4E7] border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] rounded-lg hover:bg-[#F4F3EF] dark:hover:bg-[#27272A] cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FORWARD MESSAGE MODAL */}
      {forwardingMessage && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] dark:bg-[#111115] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111318] dark:text-white">
                Forward Message
              </h3>
              <button
                type="button"
                onClick={() => setForwardingMessage(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate bg-slate-50 dark:bg-[#09090B] p-2.5 rounded-lg">
              {getMessagePlaintext(forwardingMessage)}
            </p>
            <div className="max-h-60 overflow-y-auto divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
              {conversations.map((c) => {
                const m = getConversationMeta(c);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void handleForwardToConversation(c.id)}
                    className="w-full py-2.5 px-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                      {m.title}
                    </span>
                    <span className="text-[11px] text-[#4338CA] font-semibold">Send</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ENHANCED LOCATION SHARING MODAL (GPS + SEARCH + MAP + LIVE/STATIC) */}
      {showLocationModal && (
        <EnhancedLocationModal
          initialMode={locationInitialMode}
          onShare={handleShareEnhancedLocation}
          onClose={() => setShowLocationModal(false)}
        />
      )}

      {/* LIVE CAMERA CAPTURE MODAL */}
      {showCameraModal && (
        <CameraCaptureModal
          onCapture={(file) => handleSelectValidatedFile(file, 'camera')}
          onClose={() => setShowCameraModal(false)}
        />
      )}

      {/* DOCUMENT SCANNER MODAL */}
      {showScannerModal && (
        <DocumentScannerModal
          onAttach={(file) => handleSelectValidatedFile(file, 'camera')}
          onClose={() => setShowScannerModal(false)}
        />
      )}

      {/* VIDEO NOTE MODAL */}
      {showVideoNoteModal && (
        <VideoNoteModal
          onAttach={(file) => handleSelectValidatedFile(file, 'media')}
          onClose={() => setShowVideoNoteModal(false)}
        />
      )}

      {/* SHORT VIDEO REPLY / REACTION MODAL */}
      {videoReplyTarget && (
        <VideoReplyModal
          title="Video Reply & Reaction"
          contextLabel={`Replying to ${videoReplyTarget.senderDisplayName || 'message'}`}
          contextPreview={getMessagePlaintext(videoReplyTarget).slice(0, 90) || 'Attachment'}
          onRecorded={(payload) => {
            setPendingVideoPreview({ target: videoReplyTarget, payload });
            setVideoReplyTarget(null);
          }}
          onStage={(payload) => handleStageVideoReply(videoReplyTarget, payload)}
          onSend={(payload) => handleSendVideoReply(videoReplyTarget, payload)}
          onClose={() => setVideoReplyTarget(null)}
        />
      )}

      {/* INLINE VIDEO REPLY / REACTION PREVIEW MODAL */}
      {pendingVideoPreview && (
        <VideoReplyPreviewModal
          payload={pendingVideoPreview.payload}
          contextLabel={`Replying to ${pendingVideoPreview.target.senderDisplayName || 'message'}`}
          contextPreview={
            getMessagePlaintext(pendingVideoPreview.target).slice(0, 90) || 'Attachment'
          }
          onRetake={() => {
            const target = pendingVideoPreview.target;
            setPendingVideoPreview(null);
            setVideoReplyTarget(target);
          }}
          onStageInChat={(finalPayload) => {
            handleStageVideoReply(pendingVideoPreview.target, finalPayload);
            setPendingVideoPreview(null);
          }}
          onConfirmSend={async (finalPayload) => {
            await handleSendVideoReply(pendingVideoPreview.target, finalPayload);
            setPendingVideoPreview(null);
          }}
          onClose={() => setPendingVideoPreview(null)}
        />
      )}

      {/* GIF PICKER MODAL */}
      {showGifModal && (
        <GifPickerModal
          onSend={(card) => handleShareRichCard(card)}
          onClose={() => setShowGifModal(false)}
        />
      )}

      {/* STICKER PICKER MODAL */}
      {showStickerModal && (
        <StickerPickerModal
          onSend={(card) => handleShareRichCard(card)}
          onClose={() => setShowStickerModal(false)}
        />
      )}

      {/* QR CODE SHARE MODAL */}
      {showQrModal && (
        <QrShareModal
          defaultProfilePayload={`${window.location.origin}/?u=${encodeURIComponent(currentUser.username)}`}
          defaultProfileLabel={`${currentUser.displayName} (@${currentUser.username})`}
          onSend={(card) => handleShareRichCard(card)}
          onClose={() => setShowQrModal(false)}
        />
      )}

      {/* SHARED CHECKLIST MODAL */}
      {showChecklistModal && (
        <ChecklistModal
          onSend={(card) => handleShareRichCard(card)}
          onClose={() => setShowChecklistModal(false)}
        />
      )}

      {/* REMINDER MODAL */}
      {showReminderModal && activeConversation && (
        <ReminderModal
          conversationId={activeConversation.id}
          onSend={(card) => handleShareRichCard(card)}
          onClose={() => setShowReminderModal(false)}
        />
      )}

      {/* GROUP ANNOUNCEMENT MODAL */}
      {showAnnouncementModal && (
        <AnnouncementModal
          onSend={(card) => handleShareRichCard(card)}
          onClose={() => setShowAnnouncementModal(false)}
        />
      )}

      {/* SCHEDULED MESSAGES MODAL */}
      {showScheduleModal && activeConversation && (
        <ScheduleMessageModal
          conversationId={activeConversation.id}
          initialText={draft}
          onScheduled={() => {
            handleDraftChange('');
            showToast('Message scheduled for automatic delivery');
          }}
          onClose={() => setShowScheduleModal(false)}
        />
      )}

      {/* EVENT INVITATION MODAL */}
      {showEventModal && (
        <EventShareModal
          onShare={(card) => handleShareRichCard(card)}
          onClose={() => setShowEventModal(false)}
        />
      )}

      {/* WEBSITE LINK MODAL */}
      {showLinkModal && (
        <LinkShareModal
          onShare={(card) => handleShareRichCard(card)}
          onClose={() => setShowLinkModal(false)}
        />
      )}

      {/* FORMATTED NOTE MODAL */}
      {showNoteModal && (
        <NoteShareModal
          onShare={(card) => handleShareRichCard(card)}
          onClose={() => setShowNoteModal(false)}
        />
      )}

      {/* RIGHT-CLICK / LONG-PRESS MESSAGE CONTEXT MENU (ALL 11 ACTIONS) */}
      {contextMenu && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/15 shadow-2xl py-1.5 text-xs overflow-hidden"
        >
          <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-slate-100 dark:border-white/10">
            {QUICK_REACTIONS.slice(0, 6).map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  void handleReactMessage(contextMenu.msg.id, em);
                  setContextMenu(null);
                }}
                className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-base cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>
          {[
            {
              label: 'Reply',
              icon: Reply,
              onClick: () => setReplyingTo(contextMenu.msg),
            },
            {
              label: 'Video reply / reaction',
              icon: Video,
              onClick: () => setVideoReplyTarget(contextMenu.msg),
            },
            {
              label: 'Forward',
              icon: Forward,
              onClick: () => setForwardingMessage(contextMenu.msg),
            },
            {
              label: 'Copy',
              icon: Copy,
              onClick: () => void handleCopyMessage(contextMenu.msg),
            },
            ...(contextMenu.msg.senderId === currentUser.id &&
            !contextMenu.msg.attachmentUrl &&
            !contextMenu.msg.locationLabel &&
            !contextMenu.msg.poll &&
            !contextMenu.msg.richCardJson
              ? [
                  {
                    label: 'Edit',
                    icon: Edit3,
                    onClick: () => {
                      setEditingMessage(contextMenu.msg);
                      setReplyingTo(null);
                      setDraft(getMessagePlaintext(contextMenu.msg));
                    },
                  },
                ]
              : []),
            {
              label: 'Pin to chat',
              icon: Pin,
              onClick: () => void handlePinMessage(contextMenu.msg.id),
            },
            {
              label: contextMenu.msg.isStarred ? 'Unstar' : 'Star message',
              icon: Star,
              onClick: () => void handleToggleStar(contextMenu.msg.id),
            },
            {
              label: 'React',
              icon: Smile,
              onClick: () => setReactingMsgId(contextMenu.msg.id),
            },
            {
              label: `Translate (${chatTranslateLang.toUpperCase()})`,
              icon: Languages,
              onClick: () => void handleTranslateMessage(contextMenu.msg),
            },
            {
              label: 'Select multiple',
              icon: CheckSquare,
              onClick: () => {
                setSelectMode(true);
                setSelectedMsgIds(new Set([contextMenu.msg.id]));
              },
            },
            ...(contextMenu.msg.senderId === currentUser.id
              ? [
                  {
                    label: 'Delete',
                    icon: Trash2,
                    danger: true,
                    onClick: () => void onDeleteMessage(contextMenu.msg.id),
                  },
                ]
              : [
                  {
                    label: 'Report',
                    icon: Flag,
                    danger: true,
                    onClick: () => setShowReportModal(true),
                  },
                ]),
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  item.onClick();
                  setContextMenu(null);
                }}
                className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                  'danger' in item && item.danger
                    ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                    : 'text-[#111115] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* WHATSAPP MODERN MODALS */}
      {showPollModal && activeConversation && (
        <PollCreatorModal
          conversationId={activeConversation.id}
          onClose={() => setShowPollModal(false)}
          onCreated={async () => {
            if (onRefreshMessages) await onRefreshMessages(activeConversation.id);
            await onRefreshConversations();
          }}
        />
      )}

      {showContactModal && (
        <ContactShareModal
          directoryUsers={directoryUsers}
          onClose={() => setShowContactModal(false)}
          onShareContact={handleShareContact}
        />
      )}

      {showStarredModal && (
        <StarredMessagesModal
          onClose={() => setShowStarredModal(false)}
          onJumpToConversation={(cid) => onSelectConversation(cid)}
        />
      )}

      {showMediaGallery && activeConversation && activeMeta && (
        <MediaGalleryModal
          conversationId={activeConversation.id}
          chatTitle={activeMeta.title}
          getChannelKey={getChannelKey}
          onClose={() => setShowMediaGallery(false)}
        />
      )}

      {lockModalMode && activeConversation && activeMeta && (
        <ChatLockModal
          conversationId={activeConversation.id}
          mode={lockModalMode}
          chatTitle={activeMeta.title}
          onClose={() => setLockModalMode(null)}
          onSuccess={(mode) => {
            if (mode === 'unlock') {
              setUnlockedConvIds((prev) => new Set(prev).add(activeConversation.id));
            } else if (mode === 'lock') {
              setUnlockedConvIds((prev) => {
                const next = new Set(prev);
                next.delete(activeConversation.id);
                return next;
              });
              void onRefreshConversations();
            } else {
              void onRefreshConversations();
            }
          }}
        />
      )}
    </div>
  );
};
