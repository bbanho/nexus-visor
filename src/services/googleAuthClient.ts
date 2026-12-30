import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import type { OAuthUserProfile } from '../types/nexus';

export const GEMINI_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/generative-language.retriever',
];

function readFirebaseConfig(): FirebaseOptions | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (!apiKey || !projectId) {
    return null;
  }

  return {
    apiKey,
    projectId,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || undefined,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || undefined,
  };
}

const firebaseConfig = readFirebaseConfig();

let authInstance: Auth | null = null;
let providerInstance: GoogleAuthProvider | null = null;

function getFirebaseAuth(): { auth: Auth; provider: GoogleAuthProvider } | null {
  if (!firebaseConfig) {
    return null;
  }
  if (!authInstance) {
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    authInstance = getAuth(app);
  }
  if (!providerInstance) {
    const provider = new GoogleAuthProvider();
    for (const scope of GEMINI_OAUTH_SCOPES) {
      provider.addScope(scope);
    }
    providerInstance = provider;
  }
  return { auth: authInstance, provider: providerInstance };
}

// Access token kept strictly in memory (never localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function isGoogleAuthConfigured(): boolean {
  return firebaseConfig !== null;
}

function toUserProfile(user: User): OAuthUserProfile {
  return {
    name: user.displayName || user.email || 'Usuário Google',
    email: user.email || '',
    photoUrl: user.photoURL || undefined,
  };
}

export function initGoogleAuth(
  onAuthenticated: (profile: OAuthUserProfile, hasToken: boolean) => void,
  onSignedOut: () => void,
): () => void {
  const ctx = getFirebaseAuth();
  if (!ctx) {
    cachedAccessToken = null;
    onSignedOut();
    return () => {};
  }

  return onAuthStateChanged(ctx.auth, (user) => {
    if (user) {
      if (!cachedAccessToken && !isSigningIn) {
        onAuthenticated(toUserProfile(user), false);
        return;
      }
      onAuthenticated(toUserProfile(user), Boolean(cachedAccessToken));
    } else {
      cachedAccessToken = null;
      onSignedOut();
    }
  });
}

export async function signInWithGoogleWeb(): Promise<{
  profile: OAuthUserProfile;
  accessToken: string;
}> {
  const ctx = getFirebaseAuth();
  if (!ctx) {
    throw new Error(
      'Login Google OAuth Web não está configurado. Defina VITE_FIREBASE_API_KEY e VITE_FIREBASE_PROJECT_ID no ambiente.',
    );
  }

  try {
    isSigningIn = true;
    const result = await signInWithPopup(ctx.auth, ctx.provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('O provedor Google não retornou access token em memória.');
    }
    cachedAccessToken = credential.accessToken;
    return {
      profile: toUserProfile(result.user),
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleWeb(): Promise<void> {
  cachedAccessToken = null;
  const ctx = getFirebaseAuth();
  if (!ctx) {
    return;
  }
  await signOut(ctx.auth);
}

export function getInMemoryGoogleToken(): string | null {
  return cachedAccessToken;
}
