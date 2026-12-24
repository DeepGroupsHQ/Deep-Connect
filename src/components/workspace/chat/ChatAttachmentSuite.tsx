import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  BarChart3,
  Bell,
  Calendar,
  CalendarPlus,
  Camera,
  Check,
  CheckSquare,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  MapPin,
  Megaphone,
  Music,
  Navigation,
  QrCode,
  Radio,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Smile,
  Square,
  StickyNote,
  StopCircle,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { UserAvatar } from '../../BrandLogo.tsx';
import { apiFetch } from '../../../lib/api.ts';
import type { ChatMessage, RichCardPayload } from '../../../types/deepconnect.ts';

export type AttachmentActionType =
  | 'camera'
  | 'media'
  | 'scanner'
  | 'videonote'
  | 'document'
  | 'audio'
  | 'gif'
  | 'sticker'
  | 'qr'
  | 'contact'
  | 'location'
  | 'livelocation'
  | 'poll'
  | 'event'
  | 'checklist'
  | 'reminder'
  | 'link'
  | 'note'
  | 'announcement';

interface AttachmentOptionDef {
  id: AttachmentActionType;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
  groupOnly?: boolean;
}

const ATTACHMENT_OPTIONS: AttachmentOptionDef[] = [
  {
    id: 'camera',
    label: 'Camera',
    hint: 'Capture photo',
    icon: Camera,
    badgeClass: 'bg-[#0866FF] text-white shadow-[#0866FF]/25',
  },
  {
    id: 'media',
    label: 'Photos & Videos',
    hint: 'Images & clips',
    icon: ImageIcon,
    badgeClass: 'bg-[#6428E8] text-white shadow-[#6428E8]/25',
  },
  {
    id: 'scanner',
    label: 'Doc Scanner',
    hint: 'Scan & enhance',
    icon: ScanLine,
    badgeClass: 'bg-[#111115] text-white dark:bg-blue-700 shadow-[#111115]/25',
  },
  {
    id: 'videonote',
    label: 'Video Note',
    hint: '60s circle clip',
    icon: Video,
    badgeClass: 'bg-violet-600 text-white shadow-violet-600/25',
  },
  {
    id: 'document',
    label: 'Documents',
    hint: 'PDF, DOCX, files',
    icon: FileText,
    badgeClass: 'bg-slate-800 text-white dark:bg-[#1E3A8A] shadow-slate-800/25',
  },
  {
    id: 'audio',
    label: 'Audio Files',
    hint: 'MP3, WAV, clips',
    icon: Music,
    badgeClass: 'bg-rose-600 text-white shadow-rose-600/25',
  },
  {
    id: 'gif',
    label: 'GIFs',
    hint: 'Animated search',
    icon: Film,
    badgeClass: 'bg-[#6428E8] text-white shadow-[#6428E8]/25',
  },
  {
    id: 'sticker',
    label: 'Stickers',
    hint: 'Expressive packs',
    icon: Smile,
    badgeClass: 'bg-pink-600 text-white shadow-pink-600/25',
  },
  {
    id: 'qr',
    label: 'QR Code',
    hint: 'Scannable card',
    icon: QrCode,
    badgeClass: 'bg-[#111115] text-white dark:bg-indigo-600 shadow-[#111115]/25',
  },
  {
    id: 'location',
    label: 'Location',
    hint: 'Static map pin',
    icon: MapPin,
    badgeClass: 'bg-emerald-600 text-white shadow-emerald-600/25',
  },
  {
    id: 'livelocation',
    label: 'Live Location',
    hint: 'Real-time share',
    icon: Radio,
    badgeClass: 'bg-[#0866FF] text-white shadow-[#0866FF]/25',
  },
  {
    id: 'contact',
    label: 'Contact Card',
    hint: 'Share & save',
    icon: UserCheck,
    badgeClass: 'bg-sky-600 text-white shadow-sky-600/25',
  },
  {
    id: 'poll',
    label: 'Poll',
    hint: 'Live voting',
    icon: BarChart3,
    badgeClass: 'bg-amber-500 text-white shadow-amber-500/25',
  },
  {
    id: 'event',
    label: 'Calendar Event',
    hint: 'Invite + .ics',
    icon: Calendar,
    badgeClass: 'bg-[#6428E8] text-white shadow-[#6428E8]/25',
  },
  {
    id: 'checklist',
    label: 'Checklist',
    hint: 'Shared tasks',
    icon: CheckSquare,
    badgeClass: 'bg-teal-600 text-white shadow-teal-600/25',
  },
  {
    id: 'reminder',
    label: 'Reminder',
    hint: 'Scheduled alert',
    icon: Bell,
    badgeClass: 'bg-amber-600 text-white shadow-amber-600/25',
  },
  {
    id: 'link',
    label: 'Website Link',
    hint: 'Preview card',
    icon: Link2,
    badgeClass: 'bg-[#0866FF] text-white shadow-[#0866FF]/25',
  },
  {
    id: 'note',
    label: 'Shared Note',
    hint: 'Formatted note',
    icon: StickyNote,
    badgeClass: 'bg-indigo-600 text-white shadow-indigo-600/25',
  },
  {
    id: 'announcement',
    label: 'Announcement',
    hint: 'Group broadcast',
    icon: Megaphone,
    badgeClass: 'bg-[#6428E8] text-white shadow-[#6428E8]/25',
    groupOnly: true,
  },
];

// =========================================================================
// 1. ATTACHMENT (+) POPUP MENU
// =========================================================================

export const AttachmentPopupMenu: React.FC<{
  isGroup?: boolean;
  onSelect: (action: AttachmentActionType) => void;
  onClose: () => void;
}> = ({ isGroup = false, onSelect, onClose }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [onClose]);

  const visibleOptions = ATTACHMENT_OPTIONS.filter((opt) => !opt.groupOnly || isGroup);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Attachment options"
      className="absolute bottom-[calc(100%+10px)] left-2 sm:left-4 z-30 w-[min(94vw,600px)] max-h-[68vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#111115] border border-slate-200/90 dark:border-white/15 shadow-2xl shadow-[#111115]/20 p-3.5 sm:p-4 animate-in fade-in slide-in-from-bottom-2 duration-150"
    >
      <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100 dark:border-white/10 sticky top-0 bg-white dark:bg-[#111115] z-10">
        <div>
          <p className="text-xs font-bold tracking-tight text-[#111115] dark:text-white">
            Share to conversation
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Media, scanner, video notes, GIFs, stickers, QR, checklists & reminders
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close attachment menu"
          className="p-1.5 rounded-lg text-slate-400 hover:text-[#111115] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {visibleOptions.map((opt) => {
          const Icon = opt.icon;
          return (
            <button
              key={opt.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onSelect(opt.id);
                onClose();
              }}
              className="group flex sm:flex-col items-center sm:justify-center gap-2.5 sm:gap-1.5 p-2.5 rounded-xl border border-transparent hover:border-[#0866FF]/25 hover:bg-[#0866FF]/[0.06] dark:hover:bg-white/5 transition-all text-left sm:text-center cursor-pointer"
            >
              <span
                className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-sm shrink-0 transition-transform group-hover:scale-105 ${opt.badgeClass}`}
              >
                <Icon className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#111115] dark:text-white leading-tight truncate">
                  {opt.label}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight truncate sm:hidden">
                  {opt.hint}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// =========================================================================
// 2. LIVE CAMERA CAPTURE MODAL
// =========================================================================

export const CameraCaptureModal: React.FC<{
  onCapture: (file: File) => void;
  onClose: () => void;
}> = ({ onCapture, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      setStarting(true);
      setCameraError(null);
      stopCamera();
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera API is unavailable in this browser. Use device capture below.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (!active) return;
        setCameraError(
          err instanceof Error
            ? err.message
            : 'Camera permission was denied. You can still pick or capture a photo below.',
        );
      } finally {
        if (active) setStarting(false);
      }
    };
    if (!capturedUrl) {
      void startCamera();
    }
    return () => {
      active = false;
      stopCamera();
    };
  }, [facingMode, capturedUrl]);

  const handleSnap = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-photo-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        const url = URL.createObjectURL(blob);
        setCapturedFile(file);
        setCapturedUrl(url);
        stopCamera();
      },
      'image/jpeg',
      0.9,
    );
  };

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedFile(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-lg w-full overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">Camera Capture</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Photo will be end-to-end encrypted before sending
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-[#111115] flex items-center justify-center">
            {capturedUrl ? (
              <img src={capturedUrl} alt="Captured preview" className="w-full h-full object-cover" />
            ) : cameraError ? (
              <div className="p-6 text-center space-y-3">
                <Camera className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-200 max-w-xs mx-auto">{cameraError}</p>
                <input
                  ref={fallbackInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onCapture(file);
                      onClose();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="px-4 py-2 rounded-lg bg-[#0866FF] text-white text-xs font-semibold cursor-pointer"
                >
                  Open Device Camera / Photo Picker
                </button>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {starting && (
                  <div className="absolute inset-0 bg-[#111115]/70 flex items-center justify-center gap-2 text-white text-xs">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Requesting camera access...
                  </div>
                )}
              </>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          <div className="flex items-center justify-between gap-2">
            {capturedFile ? (
              <>
                <button
                  type="button"
                  onClick={handleRetake}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCapture(capturedFile);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Attach Photo
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))
                  }
                  disabled={Boolean(cameraError)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Switch Camera
                </button>
                <button
                  type="button"
                  onClick={handleSnap}
                  disabled={starting || Boolean(cameraError)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Capture Photo
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. ENHANCED LOCATION SHARING MODAL (GPS + SEARCH + MAP PIN + LIVE/STATIC)
// =========================================================================

interface LocationSearchResult {
  label: string;
  address: string;
  lat: number;
  lng: number;
}

export interface LocationSharePayload {
  label: string;
  lat: string;
  lng: string;
  isLiveLocation: boolean;
  liveLocationDurationMin: number;
}

export const EnhancedLocationModal: React.FC<{
  initialMode?: 'static' | 'live';
  onShare: (payload: LocationSharePayload) => Promise<void>;
  onClose: () => void;
}> = ({ initialMode = 'static', onShare, onClose }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<LocationSearchResult[]>([]);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedLat, setSelectedLat] = useState<number>(17.38504);
  const [selectedLng, setSelectedLng] = useState<number>(78.48667);
  const [hasPicked, setHasPicked] = useState(false);
  const [label, setLabel] = useState('');
  const [shareMode, setShareMode] = useState<'static' | 'live'>(initialMode);
  const [liveDurationMin, setLiveDurationMin] = useState<number>(60);
  const [submitting, setSubmitting] = useState(false);

  const handleRequestGps = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setSelectedLat(lat);
        setSelectedLng(lng);
        setHasPicked(true);
        if (!label.trim()) {
          setLabel('Current GPS Location');
        }
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setError('Location permission denied. Search for an address or tap the map below instead.');
        } else {
          setError('Unable to fetch current GPS fix. You can search or pick a location below.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSearchPlaces = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    try {
      // First try existing Deep Connect maps search API
      const res = await apiFetch<{
        places?: Array<{
          name?: string;
          formattedAddress?: string;
          location?: { lat: number; lng: number };
          lat?: number;
          lng?: number;
        }>;
      }>('/api/maps/search', {
        method: 'POST',
        body: JSON.stringify({ query: q, maxResults: 5 }),
      });

      const mapped: LocationSearchResult[] = (res.places || [])
        .map((p) => {
          const lat = p.location?.lat ?? p.lat;
          const lng = p.location?.lng ?? p.lng;
          if (typeof lat !== 'number' || typeof lng !== 'number') return null;
          return {
            label: p.name || p.formattedAddress || q,
            address: p.formattedAddress || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            lat,
            lng,
          };
        })
        .filter((x): x is LocationSearchResult => Boolean(x));

      if (mapped.length > 0) {
        setSearchResults(mapped);
        return;
      }
      throw new Error('fallback');
    } catch {
      // Fallback to OpenStreetMap Nominatim for reliable global place search
      try {
        const osmRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
          { headers: { Accept: 'application/json' } },
        );
        const osmData = (await osmRes.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
        }>;
        const mapped: LocationSearchResult[] = osmData.map((item) => ({
          label: item.display_name.split(',')[0] || q,
          address: item.display_name,
          lat: Number(item.lat),
          lng: Number(item.lon),
        }));
        setSearchResults(mapped);
        if (mapped.length === 0) {
          setError('No matching locations found. Try a broader city or landmark name.');
        }
      } catch {
        setError('Could not search locations right now. Enter coordinates or place name manually.');
      }
    } finally {
      setSearching(false);
    }
  };

  // Interactive map pin nudge/click over OSM preview box
  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width - 0.5; // -0.5 to 0.5
    const relY = 0.5 - (e.clientY - rect.top) / rect.height; // -0.5 to 0.5
    const spanLng = 0.04;
    const spanLat = 0.025;
    const nextLat = Math.max(-85, Math.min(85, Number((selectedLat + relY * spanLat).toFixed(5))));
    const nextLng = Math.max(-180, Math.min(180, Number((selectedLng + relX * spanLng).toFixed(5))));
    setSelectedLat(nextLat);
    setSelectedLng(nextLng);
    setHasPicked(true);
    if (!label.trim() || label === 'Pinned Map Location') {
      setLabel('Pinned Map Location');
    }
  };

  const osmEmbedUrl = useMemo(() => {
    const dLng = 0.02;
    const dLat = 0.0125;
    const bbox = `${(selectedLng - dLng).toFixed(5)},${(selectedLat - dLat).toFixed(5)},${(selectedLng + dLng).toFixed(5)},${(selectedLat + dLat).toFixed(5)}`;
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${selectedLat.toFixed(5)},${selectedLng.toFixed(5)}`;
  }, [selectedLat, selectedLng]);

  const handleConfirmShare = async () => {
    const finalLabel = label.trim() || `${selectedLat.toFixed(4)}, ${selectedLng.toFixed(4)}`;
    setSubmitting(true);
    setError(null);
    try {
      await onShare({
        label: finalLabel,
        lat: selectedLat.toFixed(5),
        lng: selectedLng.toFixed(5),
        isLiveLocation: shareMode === 'live',
        liveLocationDurationMin: liveDurationMin,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share location.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between sticky top-0 bg-white dark:bg-[#111115] z-10">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">Share Location</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                GPS permission requested only when you tap Current Location
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {/* Mode Toggle: Static vs Live Location */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => setShareMode('static')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                shareMode === 'static'
                  ? 'bg-white dark:bg-[#0866FF] text-[#111115] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              Static Location
            </button>
            <button
              type="button"
              onClick={() => setShareMode('live')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                shareMode === 'live'
                  ? 'bg-[#0866FF] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Live Location
            </button>
          </div>

          {shareMode === 'live' && (
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#0866FF]/10 border border-[#0866FF]/25">
              <span className="text-xs font-semibold text-[#111115] dark:text-blue-200">
                Live share duration
              </span>
              <div className="flex items-center gap-1.5">
                {[15, 60, 480].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setLiveDurationMin(mins)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      liveDurationMin === mins
                        ? 'bg-[#0866FF] text-white'
                        : 'bg-white dark:bg-[#111115] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/15'
                    }`}
                  >
                    {mins === 15 ? '15m' : mins === 60 ? '1h' : '8h'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Current GPS + Place Search */}
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleRequestGps}
              disabled={locating}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0866FF]/10 hover:bg-[#0866FF]/20 text-[#0866FF] dark:text-blue-300 text-xs font-semibold border border-[#0866FF]/25 cursor-pointer shrink-0"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Crosshair className="w-3.5 h-3.5" />
              )}
              {locating ? 'Locating...' : 'Use Current Location'}
            </button>
            <form onSubmit={handleSearchPlaces} className="flex-1 flex gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search city, street, or landmark..."
                  className="w-full pl-8 pr-3 py-2.5 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !searchQuery.trim()}
                className="px-3.5 py-2 rounded-xl bg-[#111115] dark:bg-[#6428E8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {searching ? '...' : 'Find'}
              </button>
            </form>
          </div>

          {searchResults.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/10 max-h-36 overflow-y-auto">
              {searchResults.map((item, idx) => (
                <button
                  key={`${item.lat}-${item.lng}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedLat(item.lat);
                    setSelectedLng(item.lng);
                    setLabel(item.label);
                    setHasPicked(true);
                    setSearchResults([]);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-white/5 flex items-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#0866FF] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.address}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Interactive Map Picker & Live Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Tap anywhere on the map overlay to reposition pin</span>
              <span className="font-mono">
                {selectedLat.toFixed(4)}, {selectedLng.toFixed(4)}
              </span>
            </div>
            <div className="relative h-48 rounded-xl overflow-hidden border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-slate-900">
              <iframe
                title="Location map preview"
                src={osmEmbedUrl}
                className="w-full h-full border-0 pointer-events-none"
                loading="lazy"
              />
              <div
                onClick={handleMapClick}
                title="Click to adjust map pin"
                className="absolute inset-0 cursor-crosshair flex items-center justify-center bg-transparent hover:bg-[#0866FF]/5 transition-colors"
              >
                <span className="px-2 py-1 rounded-full bg-[#111115]/80 text-white text-[10px] font-semibold backdrop-blur-xs shadow-md translate-y-6">
                  {shareMode === 'live' ? 'Live Pin' : 'Static Pin'} · Click to move
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#111115] dark:text-slate-200">
              Location label
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                setHasPicked(true);
              }}
              placeholder="e.g. HITEC City, Hyderabad or Meet at Gate 2"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || (!hasPicked && !label.trim())}
              onClick={() => void handleConfirmShare()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              {submitting
                ? 'Sharing...'
                : shareMode === 'live'
                  ? `Share Live (${liveDurationMin === 15 ? '15m' : liveDurationMin === 60 ? '1h' : '8h'})`
                  : 'Share Static Location'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. EVENT INVITATION MODAL
// =========================================================================

export const EventShareModal: React.FC<{
  onShare: (card: Extract<RichCardPayload, { kind: 'event' }>) => Promise<void>;
  onClose: () => void;
}> = ({ onShare, onClose }) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState('15:00');
  const [location, setLocation] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter an event title.');
      return;
    }
    if (meetingUrl.trim()) {
      try {
        const u = new URL(meetingUrl.trim());
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          throw new Error('bad');
        }
      } catch {
        setError('Meeting link must start with https:// or http://.');
        return;
      }
    }
    setSubmitting(true);
    setError(null);
    try {
      await onShare({
        kind: 'event',
        title: title.trim(),
        date,
        time,
        location: location.trim() || undefined,
        meetingUrl: meetingUrl.trim() || undefined,
        description: description.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share event.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#6428E8] text-white flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </span>
            <h3 className="text-base font-bold text-[#111115] dark:text-white">
              Share Event Invitation
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <p className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 rounded-lg">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event title (e.g. Product Launch Sync)"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6428E8]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
            />
            <input
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
            />
          </div>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Venue or room (optional)"
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
          />
          <input
            type="url"
            value={meetingUrl}
            onChange={(e) => setMeetingUrl(e.target.value)}
            placeholder="Meeting link https://... (optional)"
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
          />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Agenda or notes (optional)"
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white resize-none"
          />
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#6428E8] hover:bg-[#531FD0] text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Sharing...' : 'Send Invitation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 5. WEBSITE LINK SHARE MODAL
// =========================================================================

export const LinkShareModal: React.FC<{
  onShare: (card: Extract<RichCardPayload, { kind: 'link' }>) => Promise<void>;
  onClose: () => void;
}> = ({ onShare, onClose }) => {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const normalizedPreview = useMemo(() => {
    const raw = url.trim();
    if (!raw) return null;
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return {
        url: parsed.toString(),
        domain: parsed.hostname.replace(/^www\./, ''),
      };
    } catch {
      return null;
    }
  }, [url]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizedPreview) {
      setError('Please enter a valid website URL (https://example.com).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onShare({
        kind: 'link',
        url: normalizedPreview.url,
        domain: normalizedPreview.domain,
        title: title.trim() || normalizedPreview.domain,
        description: description.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white flex items-center justify-center">
              <Link2 className="w-4 h-4" />
            </span>
            <h3 className="text-base font-bold text-[#111115] dark:text-white">
              Share Website Link
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <p className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 rounded-lg">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://deepconnect.app/docs"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Link title (optional)"
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
          />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short summary or context (optional)"
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white resize-none"
          />

          {normalizedPreview && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-1">
              <p className="text-[11px] font-semibold text-[#0866FF] flex items-center gap-1">
                <Globe className="w-3 h-3" /> {normalizedPreview.domain}
              </p>
              <p className="text-xs font-bold text-[#111115] dark:text-white truncate">
                {title.trim() || normalizedPreview.domain}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {normalizedPreview.url}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !normalizedPreview}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Sharing...' : 'Send Link Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 6. FORMATTED NOTE SHARE MODAL
// =========================================================================

export const NoteShareModal: React.FC<{
  onShare: (card: Extract<RichCardPayload, { kind: 'note' }>) => Promise<void>;
  onClose: () => void;
}> = ({ onShare, onClose }) => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [accent, setAccent] = useState<'blue' | 'purple' | 'navy' | 'amber'>('blue');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const insertFormat = (snippet: string) => {
    setContent((prev) => (prev ? `${prev}\n${snippet}` : snippet));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError('Enter both a note title and body.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onShare({
        kind: 'note',
        title: title.trim(),
        content: content.trim(),
        accent,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share note.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#111115] dark:bg-[#6428E8] text-white flex items-center justify-center">
              <StickyNote className="w-4 h-4" />
            </span>
            <h3 className="text-base font-bold text-[#111115] dark:text-white">
              Share Formatted Note
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <p className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 rounded-lg">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note title (e.g. Sprint Action Items)"
            className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => insertFormat('- Bullet point')}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
              >
                • List
              </button>
              <button
                type="button"
                onClick={() => insertFormat('[ ] Action item')}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
              >
                ☑ Task
              </button>
              <button
                type="button"
                onClick={() => insertFormat('**Highlight**')}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
              >
                Bold
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'blue', bg: 'bg-[#0866FF]' },
                  { id: 'purple', bg: 'bg-[#6428E8]' },
                  { id: 'navy', bg: 'bg-[#111115]' },
                  { id: 'amber', bg: 'bg-amber-500' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`Note color ${c.id}`}
                  onClick={() => setAccent(c.id)}
                  className={`w-5 h-5 rounded-full ${c.bg} cursor-pointer transition-transform ${
                    accent === c.id ? 'ring-2 ring-offset-2 ring-[#0866FF] scale-110' : ''
                  }`}
                />
              ))}
            </div>
          </div>

          <textarea
            rows={5}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write your note... Supports **bold**, - bullets, and [ ] checklist items."
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
          />

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Sharing...' : 'Send Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 7. MESSAGE CARD RENDERERS (LOCATION LIVE/STATIC, CONTACT SAVE, EVENT/LINK/NOTE)
// =========================================================================

export const LocationMessageCard: React.FC<{
  msg: ChatMessage;
  isOwn: boolean;
  onStopLiveLocation?: (messageId: number) => Promise<void>;
}> = ({ msg, isOwn, onStopLiveLocation }) => {
  const [stopping, setStopping] = useState(false);

  const latNum = msg.locationLat ? Number(msg.locationLat) : null;
  const lngNum = msg.locationLng ? Number(msg.locationLng) : null;
  const hasCoords =
    latNum !== null && lngNum !== null && Number.isFinite(latNum) && Number.isFinite(lngNum);

  const isLive = Boolean(msg.isLiveLocation);
  const expiresMs = msg.liveLocationExpiresAt ? new Date(msg.liveLocationExpiresAt).getTime() : null;
  const isExpired = expiresMs !== null && Date.now() > expiresMs;
  const isActivelyLive = isLive && !msg.liveLocationStopped && !isExpired;

  const remainingLabel = useMemo(() => {
    if (!isActivelyLive || !expiresMs) return null;
    const mins = Math.max(1, Math.round((expiresMs - Date.now()) / 60000));
    if (mins >= 60) {
      const hrs = Math.floor(mins / 60);
      const rem = mins % 60;
      return `${hrs}h ${rem}m left`;
    }
    return `${mins}m left`;
  }, [isActivelyLive, expiresMs]);

  const mapEmbedUrl = hasCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${(lngNum! - 0.012).toFixed(5)},${(latNum! - 0.008).toFixed(5)},${(lngNum! + 0.012).toFixed(5)},${(latNum! + 0.008).toFixed(5)}&layer=mapnik&marker=${latNum!.toFixed(5)},${lngNum!.toFixed(5)}`
    : null;

  const mapsLink = hasCoords
    ? `https://www.openstreetmap.org/?mlat=${latNum!.toFixed(5)}&mlon=${lngNum!.toFixed(5)}#map=15/${latNum!.toFixed(5)}/${lngNum!.toFixed(5)}`
    : null;

  return (
    <div
      className={`rounded-xl overflow-hidden border min-w-[240px] max-w-[300px] ${
        isOwn
          ? 'bg-white/12 border-white/25 text-white'
          : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
      }`}
    >
      {mapEmbedUrl && (
        <div className="relative h-32 w-full bg-slate-200 dark:bg-slate-900">
          <iframe
            title={msg.locationLabel || 'Shared location map'}
            src={mapEmbedUrl}
            className="w-full h-full border-0 pointer-events-none"
            loading="lazy"
          />
          <span
            className={`absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-sm ${
              isActivelyLive
                ? 'bg-emerald-500 text-white'
                : isLive
                  ? 'bg-slate-700/90 text-slate-200'
                  : 'bg-[#111115]/85 text-white'
            }`}
          >
            {isActivelyLive && (
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            )}
            {isActivelyLive
              ? `Live Location${remainingLabel ? ` · ${remainingLabel}` : ''}`
              : isLive
                ? 'Live Location Ended'
                : 'Static Location'}
          </span>
        </div>
      )}

      <div className="p-2.5 space-y-2">
        <div className="flex items-start gap-2">
          <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          <div className="min-w-0 flex-1">
            {!mapEmbedUrl && (
              <span className="inline-block mb-1 text-[10px] font-bold uppercase tracking-wider opacity-80">
                {isActivelyLive ? 'Live Location' : isLive ? 'Live Ended' : 'Static Location'}
              </span>
            )}
            <p className="text-xs font-bold leading-snug truncate">
              {msg.locationLabel || 'Shared Location'}
            </p>
            {hasCoords && (
              <p className="text-[10px] font-mono opacity-75">
                {latNum!.toFixed(5)}, {lngNum!.toFixed(5)}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {mapsLink && (
            <a
              href={mapsLink}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                isOwn
                  ? 'bg-white/20 hover:bg-white/30 text-white'
                  : 'bg-[#0866FF] hover:bg-[#0755D8] text-white'
              }`}
            >
              <ExternalLink className="w-3 h-3" />
              Open Map
            </a>
          )}
          {isOwn && isActivelyLive && onStopLiveLocation && (
            <button
              type="button"
              disabled={stopping}
              onClick={async () => {
                setStopping(true);
                try {
                  await onStopLiveLocation(msg.id);
                } finally {
                  setStopping(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold bg-rose-500 hover:bg-rose-600 text-white cursor-pointer disabled:opacity-60"
            >
              <StopCircle className="w-3 h-3" />
              {stopping ? 'Stopping...' : 'Stop Live'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ContactMessageCard: React.FC<{
  contactCard: {
    id: number;
    displayName: string;
    username: string;
    avatarUrl?: string;
    phoneNumber?: string | null;
    bio?: string;
  };
  isOwn: boolean;
  onOpenProfile?: (userId: number) => void;
  onToast?: (msg: string) => void;
}> = ({ contactCard, isOwn, onOpenProfile, onToast }) => {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSaveContact = async () => {
    setSaving(true);
    try {
      // Connect/follow on Deep Connect if another user
      await apiFetch(`/api/users/${contactCard.id}/follow`, {
        method: 'POST',
      }).catch(() => {});

      // Also export standard .vcf vCard for device address book
      const vcard = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${contactCard.displayName}`,
        `NICKNAME:@${contactCard.username}`,
        contactCard.phoneNumber ? `TEL;TYPE=CELL:${contactCard.phoneNumber}` : '',
        `NOTE:Deep Connect Contact (@${contactCard.username})`,
        'END:VCARD',
      ]
        .filter(Boolean)
        .join('\r\n');
      const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${contactCard.username || 'contact'}.vcf`;
      a.click();
      URL.revokeObjectURL(url);

      setSaved(true);
      onToast?.(`Saved ${contactCard.displayName} to contacts`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`rounded-xl p-3 border min-w-[230px] max-w-[290px] space-y-2.5 ${
        isOwn
          ? 'bg-white/15 border-white/25 text-white'
          : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <UserAvatar
          name={contactCard.displayName}
          avatarUrl={contactCard.avatarUrl}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold truncate">{contactCard.displayName}</p>
          <p className="text-[11px] opacity-80 truncate">@{contactCard.username}</p>
          {contactCard.phoneNumber && (
            <p className="text-[10px] font-mono opacity-80 truncate">
              {contactCard.phoneNumber}
            </p>
          )}
        </div>
      </div>
      {contactCard.bio && (
        <p className="text-[11px] opacity-85 line-clamp-2">{contactCard.bio}</p>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        {onOpenProfile && (
          <button
            type="button"
            onClick={() => onOpenProfile(contactCard.id)}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
              isOwn
                ? 'bg-white/20 hover:bg-white/30 text-white'
                : 'bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
            }`}
          >
            View Profile
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveContact()}
          className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
            saved
              ? 'bg-emerald-500 text-white'
              : isOwn
                ? 'bg-white text-[#111115] hover:bg-slate-100'
                : 'bg-[#0866FF] hover:bg-[#0755D8] text-white'
          }`}
        >
          {saved ? <Check className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />}
          {saved ? 'Saved' : saving ? 'Saving...' : 'Save Contact'}
        </button>
      </div>
    </div>
  );
};

const QrCardCanvas: React.FC<{ payload: string }> = ({ payload }) => {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(payload, {
      width: 180,
      margin: 2,
      color: { dark: '#111115', light: '#FFFFFF' },
    })
      .then((u) => {
        if (active) setSrc(u);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [payload]);

  if (!src) return null;
  return (
    <div className="p-2 rounded-xl bg-white inline-block">
      <img src={src} alt="QR Code" className="w-36 h-36" />
    </div>
  );
};

export const RichAttachmentCard: React.FC<{
  messageId?: number;
  richCardJson: string;
  isOwn: boolean;
  onToggleChecklistItem?: (messageId: number, itemId: string, checked: boolean) => Promise<void>;
  onToast?: (msg: string) => void;
}> = ({ messageId, richCardJson, isOwn, onToggleChecklistItem, onToast }) => {
  const [copied, setCopied] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const card = useMemo<RichCardPayload | null>(() => {
    try {
      return JSON.parse(richCardJson) as RichCardPayload;
    } catch {
      return null;
    }
  }, [richCardJson]);

  if (!card) return null;

  if (card.kind === 'gif') {
    return (
      <div className="rounded-xl overflow-hidden max-w-[260px] border border-white/15 bg-black/10">
        <img
          src={card.url}
          alt={card.title}
          loading="lazy"
          className="w-full max-h-52 object-cover"
        />
        <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] opacity-85">
          <span className="font-semibold truncate">{card.title}</span>
          <span className="font-bold uppercase tracking-wider shrink-0">GIF</span>
        </div>
      </div>
    );
  }

  if (card.kind === 'sticker') {
    return (
      <div
        className={`rounded-2xl px-4 py-3 flex flex-col items-center gap-1 min-w-[130px] border ${
          isOwn
            ? 'bg-white/15 border-white/25 text-white'
            : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
        }`}
      >
        <span className="text-5xl leading-none select-none">{card.emoji}</span>
        <span className="text-xs font-extrabold tracking-tight">{card.label}</span>
        <span className="text-[9px] uppercase tracking-wider opacity-70">{card.pack}</span>
      </div>
    );
  }

  if (card.kind === 'qr') {
    return (
      <div
        className={`rounded-xl p-3 border min-w-[210px] max-w-[260px] space-y-2 text-center ${
          isOwn
            ? 'bg-white/15 border-white/25 text-white'
            : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-80">
          <QrCode className="w-3.5 h-3.5" />
          <span>QR Code Card</span>
        </div>
        <p className="text-xs font-bold">{card.label}</p>
        <QrCardCanvas payload={card.payload || card.content || ''} />
        <p className="text-[10px] font-mono opacity-80 break-all line-clamp-2">
          {card.payload || card.content || ''}
        </p>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(card.payload || card.content || '');
              setCopied(true);
              onToast?.('QR content copied');
              window.setTimeout(() => setCopied(false), 1600);
            } catch {
              onToast?.('Clipboard unavailable');
            }
          }}
          className={`w-full py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
            isOwn ? 'bg-white text-[#111115]' : 'bg-[#0866FF] text-white'
          }`}
        >
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy QR Content'}
        </button>
      </div>
    );
  }

  if (card.kind === 'checklist') {
    const doneCount = card.items.filter((i) => i.checked).length;
    return (
      <div
        className={`rounded-xl p-3 border min-w-[240px] max-w-[310px] space-y-2 ${
          isOwn
            ? 'bg-white/15 border-white/25 text-white'
            : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckSquare className="w-3.5 h-3.5 shrink-0" />
            <p className="text-xs font-bold truncate">{card.title}</p>
          </div>
          <span className="text-[10px] font-bold opacity-80 shrink-0">
            {doneCount}/{card.items.length}
          </span>
        </div>
        <div className="space-y-1.5">
          {card.items.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!messageId || !onToggleChecklistItem || togglingId === item.id}
              onClick={async () => {
                if (!messageId || !onToggleChecklistItem) return;
                setTogglingId(item.id);
                try {
                  await onToggleChecklistItem(messageId, item.id, !item.checked);
                } finally {
                  setTogglingId(null);
                }
              }}
              className={`w-full flex items-start gap-2 text-left text-xs px-2 py-1.5 rounded-lg transition-colors cursor-pointer ${
                isOwn ? 'hover:bg-white/10' : 'hover:bg-slate-200/60 dark:hover:bg-white/10'
              }`}
            >
              {item.checked ? (
                <CheckSquare className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <Square className="w-4 h-4 shrink-0 mt-0.5 opacity-70" />
              )}
              <span className={item.checked ? 'line-through opacity-75' : ''}>{item.text}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (card.kind === 'reminder') {
    const dt = new Date(card.remindAt);
    const formatted = Number.isNaN(dt.getTime()) ? card.remindAt : dt.toLocaleString();
    return (
      <div
        className={`rounded-xl p-3 border border-l-4 border-l-amber-500 min-w-[230px] max-w-[300px] space-y-1.5 ${
          isOwn
            ? 'bg-white/15 border-white/25 text-white'
            : 'bg-amber-50/60 dark:bg-[#111115] border-amber-200 dark:border-amber-500/30 text-[#111115] dark:text-white'
        }`}
      >
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-500">
          <Bell className="w-3.5 h-3.5" />
          <span>Scheduled Reminder</span>
        </div>
        <p className="text-xs font-bold">{card.title}</p>
        <p className="text-[11px] opacity-85 flex items-center gap-1">
          <Clock className="w-3 h-3 shrink-0" />
          {formatted}
        </p>
        {card.notes && <p className="text-[11px] opacity-80 whitespace-pre-wrap">{card.notes}</p>}
      </div>
    );
  }

  if (card.kind === 'announcement') {
    const isImportant = card.priority === 'important';
    return (
      <div
        className={`rounded-xl p-3.5 border-2 min-w-[240px] max-w-[320px] space-y-1.5 ${
          isImportant
            ? isOwn
              ? 'bg-[#6428E8]/80 border-white/40 text-white'
              : 'bg-[#6428E8]/10 border-[#6428E8]/40 text-[#111115] dark:text-white'
            : isOwn
              ? 'bg-white/15 border-white/25 text-white'
              : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
        }`}
      >
        <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider">
          <Megaphone className="w-3.5 h-3.5" />
          <span>{isImportant ? 'Important Group Announcement' : 'Group Announcement'}</span>
        </div>
        <p className="text-sm font-extrabold leading-snug">{card.title}</p>
        <p className="text-xs opacity-90 whitespace-pre-wrap leading-relaxed">{card.body}</p>
      </div>
    );
  }

  if (card.kind === 'event') {
    const handleDownloadIcs = () => {
      const compactDate = card.date.replace(/-/g, '');
      const compactTime = card.time.replace(/:/g, '').padEnd(6, '0');
      const dtStart = `${compactDate}T${compactTime}`;
      const ics = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Deep Connect//Event Invite//EN',
        'BEGIN:VEVENT',
        `SUMMARY:${card.title}`,
        `DTSTART:${dtStart}`,
        card.location ? `LOCATION:${card.location}` : '',
        card.description ? `DESCRIPTION:${card.description}` : '',
        'END:VEVENT',
        'END:VCALENDAR',
      ]
        .filter(Boolean)
        .join('\r\n');
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${card.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
      a.click();
      URL.revokeObjectURL(url);
      onToast?.('Calendar invite (.ics) downloaded');
    };

    const dateObj = new Date(`${card.date}T${card.time || '00:00'}`);
    const monthStr = Number.isNaN(dateObj.getTime())
      ? 'EVENT'
      : dateObj.toLocaleDateString(undefined, { month: 'short' }).toUpperCase();
    const dayStr = Number.isNaN(dateObj.getTime()) ? '📅' : String(dateObj.getDate());

    return (
      <div
        className={`rounded-xl p-3 border min-w-[240px] max-w-[300px] space-y-2.5 ${
          isOwn
            ? 'bg-white/15 border-white/25 text-white'
            : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="w-11 h-11 rounded-xl bg-[#6428E8] text-white flex flex-col items-center justify-center shrink-0 shadow-xs">
            <span className="text-[9px] font-bold tracking-wider leading-none">{monthStr}</span>
            <span className="text-base font-extrabold leading-tight">{dayStr}</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">
              Event Invitation
            </p>
            <p className="text-xs font-bold leading-snug">{card.title}</p>
            <p className="text-[11px] opacity-85 flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3 shrink-0" />
              {card.date} · {card.time}
            </p>
          </div>
        </div>
        {card.location && (
          <p className="text-[11px] opacity-90 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{card.location}</span>
          </p>
        )}
        {card.description && (
          <p className="text-[11px] opacity-85 whitespace-pre-wrap">{card.description}</p>
        )}
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={handleDownloadIcs}
            className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
              isOwn
                ? 'bg-white text-[#111115] hover:bg-slate-100'
                : 'bg-[#6428E8] hover:bg-[#531FD0] text-white'
            }`}
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            Add to Calendar
          </button>
          {card.meetingUrl && /^https?:\/\//i.test(card.meetingUrl) && (
            <a
              href={card.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold ${
                isOwn
                  ? 'bg-white/20 hover:bg-white/30 text-white'
                  : 'bg-[#0866FF] text-white'
              }`}
            >
              <ExternalLink className="w-3 h-3" />
              Join
            </a>
          )}
        </div>
      </div>
    );
  }

  if (card.kind === 'link') {
    const isSafe = /^https?:\/\//i.test(card.url);
    return (
      <div
        className={`rounded-xl p-3 border min-w-[230px] max-w-[300px] space-y-2 ${
          isOwn
            ? 'bg-white/15 border-white/25 text-white'
            : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
        }`}
      >
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-80">
          <Globe className="w-3.5 h-3.5" />
          <span className="truncate">{card.domain || 'Website Link'}</span>
        </div>
        <p className="text-xs font-bold leading-snug">{card.title || card.url}</p>
        {card.description && <p className="text-[11px] opacity-85">{card.description}</p>}
        <p className="text-[10px] font-mono opacity-75 truncate">{card.url}</p>
        {isSafe && (
          <a
            href={card.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-[11px] font-semibold ${
              isOwn
                ? 'bg-white text-[#111115] hover:bg-slate-100'
                : 'bg-[#0866FF] hover:bg-[#0755D8] text-white'
            }`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Website
          </a>
        )}
      </div>
    );
  }

  // Formatted Note Card
  const accentBorder =
    card.accent === 'purple'
      ? 'border-l-[#6428E8]'
      : card.accent === 'navy'
        ? 'border-l-[#111115] dark:border-l-indigo-400'
        : card.accent === 'amber'
          ? 'border-l-amber-500'
          : 'border-l-[#0866FF]';

  const renderNoteLine = (line: string, idx: number) => {
    const trimmed = line.trim();
    const isTask = trimmed.startsWith('[ ] ') || trimmed.startsWith('[x] ');
    const isDone = trimmed.startsWith('[x] ');
    const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ');
    const rawText = isTask ? trimmed.slice(4) : isBullet ? trimmed.slice(2) : line;
    const parts = rawText.split(/(\*\*[^*]+\*\*)/g);

    return (
      <div key={idx} className="flex items-start gap-1.5 text-xs leading-relaxed">
        {isTask && <span className="shrink-0">{isDone ? '☑' : '☐'}</span>}
        {isBullet && <span className="shrink-0">•</span>}
        <span className={isDone ? 'line-through opacity-75' : ''}>
          {parts.map((part, pIdx) =>
            part.startsWith('**') && part.endsWith('**') ? (
              <strong key={pIdx} className="font-bold">
                {part.slice(2, -2)}
              </strong>
            ) : (
              <React.Fragment key={pIdx}>{part}</React.Fragment>
            ),
          )}
        </span>
      </div>
    );
  };

  return (
    <div
      className={`rounded-xl p-3 border border-l-4 ${accentBorder} min-w-[230px] max-w-[310px] space-y-2 ${
        isOwn
          ? 'bg-white/15 border-white/25 text-white'
          : 'bg-slate-50 dark:bg-[#111115] border-slate-200 dark:border-white/15 text-[#111115] dark:text-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <StickyNote className="w-3.5 h-3.5 shrink-0" />
          <p className="text-xs font-bold truncate">{card.title}</p>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`${card.title}\n\n${card.content}`);
              setCopied(true);
              onToast?.('Note copied to clipboard');
              window.setTimeout(() => setCopied(false), 1800);
            } catch {
              onToast?.('Clipboard unavailable');
            }
          }}
          className="p-1 rounded-md hover:bg-black/10 cursor-pointer shrink-0"
          title="Copy note"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>
      <div className="space-y-1">{card.content.split('\n').map(renderNoteLine)}</div>
    </div>
  );
};
