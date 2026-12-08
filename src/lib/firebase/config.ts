import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || '',
};

export const isFirebaseConfigured: boolean = Boolean(firebaseConfig.apiKey);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  db = getFirestore(app);
  if (typeof window !== 'undefined') {
    auth = getAuth(app);
  }
}

export { app, auth, db };

const LOCAL_UID_STORAGE_KEY = 'tripsplit_local_user_id';

function getOrCreateLocalUserId(): string {
  if (typeof window === 'undefined') {
    return 'local-ssr-user';
  }
  try {
    const existing = window.localStorage.getItem(LOCAL_UID_STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `local-${crypto.randomUUID()}`
        : `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(LOCAL_UID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `local-session-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function waitForInitialAuthState(authInstance: Auth): Promise<User | null> {
  if (authInstance.currentUser) {
    return Promise.resolve(authInstance.currentUser);
  }
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(
      authInstance,
      (user) => {
        unsubscribe();
        resolve(user);
      },
      () => {
        unsubscribe();
        resolve(null);
      }
    );
  });
}

let pendingSignIn: Promise<string> | null = null;

/**
 * Ensures there is an active user identity and returns its uid.
 * Uses Firebase Anonymous Auth when configured, or a persistent localStorage userId in fallback mode.
 */
export async function ensureSignedIn(): Promise<string> {
  if (!isFirebaseConfigured || !auth) {
    return getOrCreateLocalUserId();
  }

  if (auth.currentUser) {
    return auth.currentUser.uid;
  }

  if (pendingSignIn) {
    return pendingSignIn;
  }

  pendingSignIn = (async () => {
    try {
      const existingUser = await waitForInitialAuthState(auth);
      if (existingUser) {
        return existingUser.uid;
      }
      const credential = await signInAnonymously(auth);
      return credential.user.uid;
    } catch {
      return getOrCreateLocalUserId();
    } finally {
      pendingSignIn = null;
    }
  })();

  return pendingSignIn;
}

/**
 * Signs in with Google via popup when Firebase Auth is configured.
 * Returns null if Firebase is not configured or if sign-in is cancelled/fails.
 */
export async function signInWithGoogle(): Promise<{
  uid: string;
  name: string;
  email?: string;
} | null> {
  if (!isFirebaseConfigured || !auth) {
    return null;
  }

  try {
    const provider = new GoogleAuthProvider();
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    return {
      uid: user.uid,
      name: user.displayName || user.email?.split('@')[0] || 'Traveler',
      email: user.email ?? undefined,
    };
  } catch {
    return null;
  }
}
