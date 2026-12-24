import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
  type UserCredential,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { UserExtendedSettings } from '../types/settings.ts';

export {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
};
export type { User, UserCredential };

// Single source of truth for Firebase configuration (no hardcoded preview URLs)
export const FIREBASE_CONFIG = {
  apiKey: firebaseConfig.apiKey,
  authDomain: firebaseConfig.authDomain,
  projectId: firebaseConfig.projectId,
  appId: firebaseConfig.appId,
  storageBucket: firebaseConfig.storageBucket,
  messagingSenderId: firebaseConfig.messagingSenderId,
};

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;
export const GOOGLE_AUTH_CONFIGURED = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
auth.useDeviceLanguage();

// Persist Firebase Auth state cleanly through Firebase's own SDK (never custom tokens in localStorage)
void setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.error('[Deep Connect Auth] Persistence setup error:', extractFirebaseErrorCode(err), err);
});

export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function extractFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || 'auth/unknown');
  }
  return 'auth/unknown';
}

export interface FriendlyAuthError {
  code: string;
  message: string;
  consoleUrl?: string;
  consoleLabel?: string;
  silent?: boolean;
}

export function getFirebaseAuthErrorDetails(error: unknown): FriendlyAuthError {
  const code = extractFirebaseErrorCode(error);
  console.error('[Deep Connect Firebase Auth Error]', code, error);

  const projectId = FIREBASE_PROJECT_ID || 'your-project';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  const providersUrl = `https://console.firebase.google.com/project/${projectId}/authentication/providers`;
  const settingsUrl = `https://console.firebase.google.com/project/${projectId}/authentication/settings`;

  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `This domain (${currentHost}) is not authorized for sign-in yet. Add it under Firebase Console > Authentication > Settings > Authorized domains.`,
        consoleUrl: settingsUrl,
        consoleLabel: 'Open Authorized Domains in Firebase Console',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        message: 'Invalid email or password. Please check your credentials and try again.',
      };
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'An account with this email already exists. Please sign in instead or reset your password.',
      };
    case 'auth/weak-password':
      return {
        code,
        message: 'Your password is too weak. Use at least 6 characters (8+ with letters and numbers recommended).',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message: `This sign-in method is currently disabled in Firebase project "${projectId}". Enable Email/Password and Google in Firebase Console.`,
        consoleUrl: providersUrl,
        consoleLabel: 'Open Sign-In Providers in Firebase Console',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error while connecting to authentication servers. Check your internet connection and try again.',
      };
    case 'auth/invalid-email':
      return {
        code,
        message: 'Please enter a valid email address.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Too many attempts from this device. Please wait a few minutes and try again.',
      };
    case 'auth/user-disabled':
      return {
        code,
        message: 'This account has been disabled. Contact support for help.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Sign-in popup was blocked. Redirecting to Google Sign-In instead...',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: '',
        silent: true,
      };
    default: {
      const rawMessage = error instanceof Error ? error.message : '';
      return {
        code,
        message: rawMessage || 'Unable to complete authentication right now. Please try again.',
      };
    }
  }
}

export async function signInWithGoogle(): Promise<UserCredential | null> {
  try {
    return await signInWithPopup(auth, googleAuthProvider);
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    console.error('[Deep Connect Google Sign-In Error]', code, err);
    if (code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleAuthProvider);
      return null;
    }
    throw err;
  }
}

export const signOutFirebase = () => signOut(auth);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface SavedAiArtifact {
  id: string;
  ownerId: string;
  kind: 'research' | 'decision' | 'layers' | 'music' | 'map_spot' | 'chat';
  title: string;
  summary: string;
  createdAt?: unknown;
}

export interface ArcadeScoreRecord {
  id: string;
  ownerId: string;
  playerName: string;
  gameId: string;
  score: number;
  wave: number;
  createdAt?: unknown;
}

export async function saveUserArtifactToFirestore(input: {
  kind: SavedAiArtifact['kind'];
  title: string;
  summary: string;
}): Promise<SavedAiArtifact | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;

  const id = `art_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `ai_artifacts/${id}`;
  const cleanTitle = (input.title || '').trim() || 'Saved Artifact';
  const cleanSummary = (input.summary || '').trim() || 'Saved from Deep Connect AI Studio';
  const payload = {
    ownerId: user.uid,
    kind: input.kind,
    title: cleanTitle.slice(0, 140),
    summary: cleanSummary.slice(0, 4000),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'ai_artifacts', id), payload);
    return {
      id,
      ownerId: user.uid,
      kind: input.kind,
      title: payload.title,
      summary: payload.summary,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserArtifactsFromFirestore(): Promise<SavedAiArtifact[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'ai_artifacts';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SavedAiArtifact, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteUserArtifactFromFirestore(id: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `ai_artifacts/${id}`;
  try {
    await deleteDoc(doc(db, 'ai_artifacts', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveArcadeScoreToFirestore(input: {
  playerName: string;
  gameId: string;
  score: number;
  wave: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const id = `score_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `arcade_scores/${id}`;
  const cleanPlayer = (input.playerName || '').trim() || 'Player';
  const cleanGameId = (input.gameId || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'signal_defense';
  try {
    await setDoc(doc(db, 'arcade_scores', id), {
      ownerId: user.uid,
      playerName: cleanPlayer.slice(0, 60),
      gameId: cleanGameId.slice(0, 40),
      score: Math.min(10000000, Math.max(0, Math.floor(input.score))),
      wave: Math.min(1000, Math.max(1, Math.floor(input.wave))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserArcadeScores(): Promise<ArcadeScoreRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'arcade_scores';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', user.uid),
      orderBy('score', 'desc'),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ArcadeScoreRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserSettingsToFirestore(
  settings: UserExtendedSettings,
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  try {
    await setDoc(doc(db, 'user_settings', user.uid), {
      ownerId: user.uid,
      themeMode: settings.themeMode,
      accentColor: settings.accentColor,
      chatTheme: settings.chatTheme,
      chatDensity: settings.chatDensity,
      animationPreference: settings.animationPreference,
      mediaAutoDownload: settings.mediaAutoDownload,
      enterToSend: Boolean(settings.enterToSend),
      defaultDisappearingTtlSec: Math.min(2592000, Math.max(0, Math.floor(settings.defaultDisappearingTtlSec || 0))),
      lastSeenVisibility: settings.lastSeenVisibility,
      locationSharingMode: settings.locationSharingMode,
      loginAlertsEnabled: Boolean(settings.loginAlertsEnabled),
      securityNotificationsEnabled: Boolean(settings.securityNotificationsEnabled),
      pushNotificationsEnabled: Boolean(settings.pushNotificationsEnabled),
      notifyCalls: Boolean(settings.notifyCalls),
      notifyLikesComments: Boolean(settings.notifyLikesComments),
      notifyFollowers: Boolean(settings.notifyFollowers),
      notifyCommunities: Boolean(settings.notifyCommunities),
      notifyChannels: Boolean(settings.notifyChannels),
      notifyEmail: Boolean(settings.notifyEmail),
      highQualityUploads: Boolean(settings.highQualityUploads),
      autoCloudBackup: Boolean(settings.autoCloudBackup),
      screenReaderOptimized: Boolean(settings.screenReaderOptimized),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    console.warn('Firestore user_settings sync skipped:', error);
    return false;
  }
}

export async function loadUserSettingsFromFirestore(): Promise<Partial<UserExtendedSettings> | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const snap = await getDoc(doc(db, 'user_settings', user.uid));
    if (!snap.exists()) return null;
    return snap.data() as Partial<UserExtendedSettings>;
  } catch (error) {
    console.warn('Firestore user_settings read skipped:', error);
    return null;
  }
}
