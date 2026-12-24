export type ThemeModePreference = 'light' | 'dark' | 'system';

export type AccentColorPreset =
  | 'electric-blue'
  | 'royal-purple'
  | 'indigo-aurora'
  | 'emerald-signal'
  | 'crimson-pulse';

export type ChatThemePreset =
  | 'default'
  | 'electric-blue'
  | 'royal-purple'
  | 'deep-navy'
  | 'emerald';

export type ChatDensityMode = 'comfortable' | 'compact';

export type AnimationPreferenceMode = 'full' | 'subtle' | 'reduced';

export type MediaAutoDownloadMode = 'wifi' | 'always' | 'never';

export type LocationSharingMode = 'off' | 'while-using' | 'contacts';

export type LastSeenVisibilityMode = 'everyone' | 'contacts' | 'nobody';

export type SettingsCategoryId =
  | 'account'
  | 'privacy'
  | 'security'
  | 'chat'
  | 'notifications'
  | 'appearance'
  | 'storage'
  | 'accessibility'
  | 'support'
  | 'about';

export interface UserExtendedSettings {
  // Privacy
  lastSeenVisibility: LastSeenVisibilityMode;
  restrictedUserIds: number[];
  locationSharingMode: LocationSharingMode;

  // Security
  loginAlertsEnabled: boolean;
  securityNotificationsEnabled: boolean;

  // Chat
  chatTheme: ChatThemePreset;
  mediaAutoDownload: MediaAutoDownloadMode;
  enterToSend: boolean;
  defaultDisappearingTtlSec: number; // 0 = off, 86400 = 24h, 604800 = 7d, 2592000 = 30d

  // Notifications
  pushNotificationsEnabled: boolean;
  notifyCalls: boolean;
  notifyLikesComments: boolean;
  notifyFollowers: boolean;
  notifyCommunities: boolean;
  notifyChannels: boolean;
  notifyEmail: boolean;

  // Appearance
  themeMode: ThemeModePreference;
  accentColor: AccentColorPreset;
  chatDensity: ChatDensityMode;
  animationPreference: AnimationPreferenceMode;

  // Data & Storage
  highQualityUploads: boolean;
  autoCloudBackup: boolean;

  // Accessibility
  screenReaderOptimized: boolean;
}

export const DEFAULT_USER_EXTENDED_SETTINGS: UserExtendedSettings = {
  lastSeenVisibility: 'everyone',
  restrictedUserIds: [],
  locationSharingMode: 'while-using',

  loginAlertsEnabled: true,
  securityNotificationsEnabled: true,

  chatTheme: 'default',
  mediaAutoDownload: 'wifi',
  enterToSend: true,
  defaultDisappearingTtlSec: 0,

  pushNotificationsEnabled: false,
  notifyCalls: true,
  notifyLikesComments: true,
  notifyFollowers: true,
  notifyCommunities: true,
  notifyChannels: true,
  notifyEmail: true,

  themeMode: 'light',
  accentColor: 'electric-blue',
  chatDensity: 'comfortable',
  animationPreference: 'full',

  highQualityUploads: true,
  autoCloudBackup: true,

  screenReaderOptimized: false,
};

export const ACCENT_COLOR_TOKENS: Record<
  AccentColorPreset,
  { label: string; primary: string; secondary: string; glow: string; swatch: string }
> = {
  'electric-blue': {
    label: 'Electric Blue',
    primary: '#0866FF',
    secondary: '#6428E8',
    glow: 'rgba(8, 102, 255, 0.34)',
    swatch: 'from-[#0866FF] to-[#6428E8]',
  },
  'royal-purple': {
    label: 'Royal Purple',
    primary: '#6428E8',
    secondary: '#0866FF',
    glow: 'rgba(100, 40, 232, 0.36)',
    swatch: 'from-[#6428E8] to-[#9333EA]',
  },
  'indigo-aurora': {
    label: 'Indigo Aurora',
    primary: '#4F46E5',
    secondary: '#0EA5E9',
    glow: 'rgba(79, 70, 229, 0.34)',
    swatch: 'from-[#4F46E5] to-[#0EA5E9]',
  },
  'emerald-signal': {
    label: 'Emerald Signal',
    primary: '#0D9488',
    secondary: '#0866FF',
    glow: 'rgba(13, 148, 136, 0.32)',
    swatch: 'from-[#0D9488] to-[#0866FF]',
  },
  'crimson-pulse': {
    label: 'Crimson Pulse',
    primary: '#E11D48',
    secondary: '#6428E8',
    glow: 'rgba(225, 29, 72, 0.32)',
    swatch: 'from-[#E11D48] to-[#6428E8]',
  },
};

export interface SettingsSearchEntry {
  id: string;
  category: SettingsCategoryId;
  categoryTitle: string;
  label: string;
  keywords: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
  // Account
  { id: 'personal-info', category: 'account', categoryTitle: 'Account Settings', label: 'Personal Information', keywords: 'name bio website location birthday avatar profile picture' },
  { id: 'username', category: 'account', categoryTitle: 'Account Settings', label: 'Username', keywords: 'handle @username availability' },
  { id: 'email-address', category: 'account', categoryTitle: 'Account Settings', label: 'Email Address', keywords: 'email verify verification code' },
  { id: 'mobile-number', category: 'account', categoryTitle: 'Account Settings', label: 'Mobile Number', keywords: 'phone sms otp country code +91' },
  { id: 'change-password', category: 'account', categoryTitle: 'Account Settings', label: 'Change Password', keywords: 'password credentials update reset' },
  { id: 'account-verification', category: 'account', categoryTitle: 'Account Settings', label: 'Account Verification', keywords: 'blue badge verified deep id' },
  { id: 'login-activity', category: 'account', categoryTitle: 'Account Settings', label: 'Login Activity', keywords: 'sessions devices recent logins ip' },
  { id: 'linked-accounts', category: 'account', categoryTitle: 'Account Settings', label: 'Linked Accounts', keywords: 'google phone email provider linked' },
  { id: 'deactivate-account', category: 'account', categoryTitle: 'Account Settings', label: 'Account Deactivation', keywords: 'deactivate pause disable temporarily' },
  { id: 'delete-account', category: 'account', categoryTitle: 'Account Settings', label: 'Delete Account', keywords: 'permanently delete remove erase' },

  // Privacy
  { id: 'private-public', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Private / Public Account', keywords: 'private account follow approval visibility' },
  { id: 'profile-visibility', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Profile & Story Visibility', keywords: 'stories direct messages who can contact' },
  { id: 'last-seen', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Last Seen', keywords: 'last active timestamp visibility' },
  { id: 'online-status', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Online Status', keywords: 'presence active online indicator' },
  { id: 'read-receipts', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Read Receipts', keywords: 'blue ticks seen delivered' },
  { id: 'typing-indicator', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Typing Indicator', keywords: 'typing bubble live status' },
  { id: 'photo-visibility', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Profile Photo Visibility', keywords: 'avatar visibility contacts nobody' },
  { id: 'blocked-accounts', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Blocked Accounts', keywords: 'block unblock users safety' },
  { id: 'restricted-accounts', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Restricted Accounts', keywords: 'restrict limit interaction quiet' },
  { id: 'location-sharing', category: 'privacy', categoryTitle: 'Privacy Settings', label: 'Location Sharing Permissions', keywords: 'gps geolocation maps permissions' },

  // Security
  { id: 'two-factor', category: 'security', categoryTitle: 'Security Settings', label: 'Two-Factor Authentication', keywords: '2fa pin two-step verification' },
  { id: 'active-sessions', category: 'security', categoryTitle: 'Security Settings', label: 'Active Sessions', keywords: 'logout sessions browser devices' },
  { id: 'linked-devices', category: 'security', categoryTitle: 'Security Settings', label: 'Linked Devices', keywords: 'qr web link desktop companion' },
  { id: 'login-alerts', category: 'security', categoryTitle: 'Security Settings', label: 'Login Alerts', keywords: 'new device alert notification' },
  { id: 'password-auth', category: 'security', categoryTitle: 'Security Settings', label: 'Password & E2EE Keys', keywords: 'encryption rsa aes key backup fingerprint' },
  { id: 'security-notifications', category: 'security', categoryTitle: 'Security Settings', label: 'Security Notifications & Spam Shield', keywords: 'spam scan phishing security alert' },

  // Chat
  { id: 'chat-wallpaper', category: 'chat', categoryTitle: 'Chat Settings', label: 'Chat Wallpaper', keywords: 'background canvas wallpaper' },
  { id: 'chat-theme', category: 'chat', categoryTitle: 'Chat Settings', label: 'Chat Theme', keywords: 'bubble color theme electric blue royal purple' },
  { id: 'chat-msg-notif', category: 'chat', categoryTitle: 'Chat Settings', label: 'Message Notifications', keywords: 'dm chat alerts' },
  { id: 'group-privacy', category: 'chat', categoryTitle: 'Chat Settings', label: 'Group Privacy', keywords: 'who can add me groups circles' },
  { id: 'media-auto-download', category: 'chat', categoryTitle: 'Chat Settings', label: 'Media Auto-Download', keywords: 'wifi cellular photos videos auto download' },
  { id: 'enter-key', category: 'chat', categoryTitle: 'Chat Settings', label: 'Enter Key Settings', keywords: 'enter to send newline keyboard' },
  { id: 'archived-chats', category: 'chat', categoryTitle: 'Chat Settings', label: 'Archived Chats', keywords: 'archive hidden conversations' },
  { id: 'disappearing-messages', category: 'chat', categoryTitle: 'Chat Settings', label: 'Disappearing Messages', keywords: 'ephemeral timer 24h 7d 30d auto delete' },

  // Notifications
  { id: 'push-notifications', category: 'notifications', categoryTitle: 'Notifications', label: 'Push Notifications', keywords: 'browser desktop push permission' },
  { id: 'notif-messages', category: 'notifications', categoryTitle: 'Notifications', label: 'Message Notifications', keywords: 'direct message alerts' },
  { id: 'notif-calls', category: 'notifications', categoryTitle: 'Notifications', label: 'Call Notifications', keywords: 'incoming voice video ringtone' },
  { id: 'notif-likes', category: 'notifications', categoryTitle: 'Notifications', label: 'Likes and Comments', keywords: 'posts reels reactions replies' },
  { id: 'notif-followers', category: 'notifications', categoryTitle: 'Notifications', label: 'Followers', keywords: 'new follower follow request' },
  { id: 'notif-communities', category: 'notifications', categoryTitle: 'Notifications', label: 'Community Updates', keywords: 'circles announcements group updates' },
  { id: 'notif-channels', category: 'notifications', categoryTitle: 'Notifications', label: 'Channel Updates', keywords: 'broadcast channel posts polls' },
  { id: 'notif-email', category: 'notifications', categoryTitle: 'Notifications', label: 'Email Notifications', keywords: 'digest email alerts' },
  { id: 'notif-sounds', category: 'notifications', categoryTitle: 'Notifications', label: 'Notification Sounds', keywords: 'chime pulse crystal pop silent audio' },

  // Appearance
  { id: 'theme-mode', category: 'appearance', categoryTitle: 'Appearance', label: 'Light / Dark / System Mode', keywords: 'light dark obsidian system default theme' },
  { id: 'accent-color', category: 'appearance', categoryTitle: 'Appearance', label: 'Accent Color', keywords: 'electric blue royal purple indigo emerald rose color' },
  { id: 'font-size', category: 'appearance', categoryTitle: 'Appearance', label: 'Font Size', keywords: 'text size small normal large xlarge' },
  { id: 'chat-display', category: 'appearance', categoryTitle: 'Appearance', label: 'Chat Display Density', keywords: 'comfortable compact spacing layout' },
  { id: 'animation-prefs', category: 'appearance', categoryTitle: 'Appearance', label: 'Animation Preferences', keywords: 'motion transitions glow animations full subtle reduced' },

  // Data & Storage
  { id: 'storage-usage', category: 'storage', categoryTitle: 'Data & Storage', label: 'Storage Usage', keywords: 'bytes mb gb images videos audio files' },
  { id: 'media-management', category: 'storage', categoryTitle: 'Data & Storage', label: 'Media Management', keywords: 'upload quality media attachments' },
  { id: 'storage-autodownload', category: 'storage', categoryTitle: 'Data & Storage', label: 'Auto-Download Settings', keywords: 'bandwidth wifi data saver' },
  { id: 'clear-cache', category: 'storage', categoryTitle: 'Data & Storage', label: 'Clear Cache', keywords: 'clear local storage cache temporary' },
  { id: 'data-export', category: 'storage', categoryTitle: 'Data & Storage', label: 'Data Export', keywords: 'download json gdpr portability' },
  { id: 'backup-settings', category: 'storage', categoryTitle: 'Data & Storage', label: 'Backup Settings', keywords: 'e2ee key backup firestore cloud sync' },

  // Accessibility
  { id: 'reduce-motion', category: 'accessibility', categoryTitle: 'Accessibility', label: 'Reduce Motion', keywords: 'disable animations vestibular comfort' },
  { id: 'a11y-text-size', category: 'accessibility', categoryTitle: 'Accessibility', label: 'Text Size', keywords: 'font scale readability larger text' },
  { id: 'screen-reader', category: 'accessibility', categoryTitle: 'Accessibility', label: 'Screen Reader, TTS & Captions', keywords: 'screen reader tts gemini voice captions language' },
  { id: 'high-contrast', category: 'accessibility', categoryTitle: 'Accessibility', label: 'High Contrast', keywords: 'contrast visibility wcag' },

  // Help & Support
  { id: 'help-center', category: 'support', categoryTitle: 'Help & Support', label: 'Help Center', keywords: 'guides documentation troubleshooting' },
  { id: 'faqs', category: 'support', categoryTitle: 'Help & Support', label: 'FAQs', keywords: 'frequently asked questions answers' },
  { id: 'contact-support', category: 'support', categoryTitle: 'Help & Support', label: 'Contact Support', keywords: 'deepgroupshq@gmail.com email support ticket' },
  { id: 'report-problem', category: 'support', categoryTitle: 'Help & Support', label: 'Report a Problem', keywords: 'bug issue crash report' },
  { id: 'send-feedback', category: 'support', categoryTitle: 'Help & Support', label: 'Send Feedback', keywords: 'suggestion feature request review' },

  // About Deep Connect
  { id: 'app-version', category: 'about', categoryTitle: 'About Deep Connect', label: 'App Version', keywords: 'version build release deep technologies' },
  { id: 'about-us', category: 'about', categoryTitle: 'About Deep Connect', label: 'About Us', keywords: 'deep technologies deep groups mission' },
  { id: 'privacy-policy', category: 'about', categoryTitle: 'About Deep Connect', label: 'Privacy Policy', keywords: 'privacy data policy' },
  { id: 'terms-conditions', category: 'about', categoryTitle: 'About Deep Connect', label: 'Terms and Conditions', keywords: 'terms service legal' },
  { id: 'community-guidelines', category: 'about', categoryTitle: 'About Deep Connect', label: 'Community Guidelines', keywords: 'safety moderation rules conduct' },
  { id: 'open-source-licenses', category: 'about', categoryTitle: 'About Deep Connect', label: 'Open Source Licenses', keywords: 'mit apache licenses packages' },
];
