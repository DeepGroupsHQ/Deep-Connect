import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BarChart3,
  Calendar,
  CircleDot,
  Film,
  Globe,
  Layers,
  PenSquare,
  Radio,
  Users,
  X,
} from 'lucide-react';

export type CreateActionKind =
  | 'post'
  | 'story'
  | 'reel'
  | 'group'
  | 'community'
  | 'channel'
  | 'poll'
  | 'event'
  | 'live';

interface CreateActionModalProps {
  open: boolean;
  onClose: () => void;
  onSelectAction: (action: CreateActionKind) => void;
}

const CREATE_ITEMS: Array<{
  id: CreateActionKind;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}> = [
  {
    id: 'post',
    title: 'Create Post',
    description: 'Share photos, videos, Spotify tracks, or updates to your feed',
    icon: PenSquare,
    accentClass: 'bg-blue-50 dark:bg-blue-950/50 text-[#0866FF] dark:text-[#60A5FA]',
  },
  {
    id: 'story',
    title: 'Upload Story',
    description: 'Publish a 24-hour visual story or highlight for followers',
    icon: CircleDot,
    accentClass: 'bg-purple-50 dark:bg-purple-950/50 text-[#6428E8] dark:text-[#A78BFA]',
  },
  {
    id: 'reel',
    title: 'Create Reel',
    description: 'Upload a vertical short video to Deep Reels',
    icon: Film,
    accentClass: 'bg-indigo-50 dark:bg-indigo-950/50 text-[#4F46E5] dark:text-[#818CF8]',
  },
  {
    id: 'group',
    title: 'Start Group',
    description: 'Launch an end-to-end encrypted group chat with members',
    icon: Users,
    accentClass: 'bg-blue-50 dark:bg-blue-950/50 text-[#0866FF] dark:text-[#60A5FA]',
  },
  {
    id: 'community',
    title: 'Create Community',
    description: 'Build a public or private Deep Circle for shared topics',
    icon: Layers,
    accentClass: 'bg-purple-50 dark:bg-purple-950/50 text-[#6428E8] dark:text-[#A78BFA]',
  },
  {
    id: 'channel',
    title: 'Create Channel',
    description: 'Broadcast announcements and media to unlimited subscribers',
    icon: Globe,
    accentClass: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
  },
  {
    id: 'poll',
    title: 'Create Poll',
    description: 'Run a live interactive vote inside any conversation',
    icon: BarChart3,
    accentClass: 'bg-violet-50 dark:bg-violet-950/50 text-[#6428E8] dark:text-[#C4B5FD]',
  },
  {
    id: 'event',
    title: 'Create Event',
    description: 'Schedule a live session, webinar, or community meetup',
    icon: Calendar,
    accentClass: 'bg-blue-50 dark:bg-blue-950/50 text-[#0866FF] dark:text-[#60A5FA]',
  },
  {
    id: 'live',
    title: 'Go Live',
    description: 'Open an audio or video live stage with real-time captions',
    icon: Radio,
    accentClass: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400',
  },
];

export const CreateActionModal: React.FC<CreateActionModalProps> = ({
  open,
  onClose,
  onSelectAction,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="create-action-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Create on Deep Connect"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.08 : 0.18 }}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.96 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.97 }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0.08 }
                : { type: 'spring', stiffness: 360, damping: 32 }
            }
            className="w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] shadow-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="w-10 h-1 bg-[#DFDDD5] dark:bg-[#27272A] rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#DFDDD5] dark:border-[#27272A]">
              <div>
                <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                  Create on Deep Connect
                </h2>
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                  Start a post, story, reel, group, community, channel, poll, event, or live room
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close create menu"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-center text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {CREATE_ITEMS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: prefersReducedMotion ? 0.05 : 0.22,
                      delay: prefersReducedMotion ? 0 : idx * 0.025,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => {
                      onClose();
                      onSelectAction(item.id);
                    }}
                    className="min-h-[84px] p-3.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D]/60 hover:border-[#0866FF] dark:hover:border-[#6428E8] hover:bg-[#F4F3EF]/70 dark:hover:bg-[#18181D] text-left flex sm:flex-col items-start gap-3 sm:gap-2.5 transition-colors cursor-pointer group"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${item.accentClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111318] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-[#A78BFA] transition-colors">
                        {item.title}
                      </p>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA] leading-snug mt-0.5 line-clamp-2">
                        {item.description}
                      </p>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
