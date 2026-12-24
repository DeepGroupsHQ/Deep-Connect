import React from 'react';
import deepConnectIcon from '../assets/images/deep_connect_icon_1797052570376.jpg';
import deepConnectFullLogo from '../assets/images/deep_connect_logo_1797052568758.jpg';

export const DEEP_CONNECT_FULL_LOGO_URL = deepConnectFullLogo;
export const DEEP_CONNECT_ICON_URL = deepConnectIcon;

interface BrandLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  useFullLockup?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'dark',
  size = 'md',
  showWordmark = true,
  useFullLockup = false,
}) => {
  if (useFullLockup && variant === 'dark') {
    const lockupHeight =
      size === 'sm' ? 'h-9' : size === 'lg' ? 'h-14' : 'h-11';
    return (
      <span className="inline-flex items-center shrink-0 select-none">
        <img
          src={deepConnectFullLogo}
          alt="Deep Connect"
          referrerPolicy="no-referrer"
          className={`${lockupHeight} w-auto object-contain rounded-lg bg-white`}
        />
      </span>
    );
  }

  const iconDimClass =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textClass =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-lg';
  const deepColor = variant === 'light' ? 'text-white' : 'text-[#111318]';
  const connectGradient =
    variant === 'light'
      ? 'bg-gradient-to-r from-[#38BDF8] via-[#60A5FA] to-[#A78BFA]'
      : 'bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#7C3AED]';
  const ringColor = variant === 'light' ? 'ring-white/20' : 'ring-slate-900/10';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <img
        src={deepConnectIcon}
        alt="Deep Connect icon"
        referrerPolicy="no-referrer"
        className={`${iconDimClass} rounded-xl object-contain p-0.5 shrink-0 ring-1 ${ringColor} bg-white shadow-xs`}
      />
      {showWordmark && (
        <span className={`font-display font-bold tracking-tight inline-flex items-baseline gap-1.5 ${textClass}`}>
          <span className={deepColor}>Deep</span>
          <span className={`${connectGradient} bg-clip-text text-transparent`}>Connect</span>
        </span>
      )}
    </span>
  );
};

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  presence?: string | null;
  showPresence?: boolean;
  isGroup?: boolean;
}

const AVATAR_SIZE_CLASSES = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

const PRESENCE_DOT_COLORS: Record<string, string> = {
  online: 'bg-teal-500',
  away: 'bg-amber-500',
  busy: 'bg-rose-500',
  offline: 'bg-zinc-400',
};

export const UserAvatar: React.FC<AvatarProps> = ({
  name,
  avatarUrl,
  size = 'md',
  presence,
  showPresence = false,
  isGroup = false,
}) => {
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const initials = (name || 'DC')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const dotColor = PRESENCE_DOT_COLORS[presence || 'offline'] || 'bg-zinc-400';
  const radiusClass = isGroup ? 'rounded-xl' : 'rounded-full';

  return (
    <div className="relative inline-flex shrink-0">
      {avatarUrl && !imgError ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${AVATAR_SIZE_CLASSES[size]} ${radiusClass} object-cover border border-[#DFDDD5] dark:border-[#27272A] bg-[#EAE8E1] dark:bg-[#18181D]`}
        />
      ) : (
        <div
          className={`${AVATAR_SIZE_CLASSES[size]} ${radiusClass} flex items-center justify-center font-display font-bold tracking-tight ${
            isGroup
              ? 'bg-[#111318] dark:bg-[#27272A] text-white'
              : 'bg-[#4338CA] dark:bg-[#6366F1] text-white'
          }`}
        >
          {initials || 'DC'}
        </div>
      )}
      {showPresence && !isGroup && (
        <span
          title={presence ? `Status: ${presence}` : 'Offline'}
          className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-[#F4F3EF] dark:ring-[#111115] ${dotColor}`}
        />
      )}
    </div>
  );
};
