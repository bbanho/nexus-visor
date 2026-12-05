import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { OAuthUserProfile } from '../types/nexus';

export const GEMINI_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/generative-language.retriever',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GEMINI_OAUTH_SCOPES) {
  provider.addScope(scope);
}

// Access token kept strictly in memory (never localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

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
  return onAuthStateChanged(auth, (user) => {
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
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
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
  await signOut(auth);
}

export function getInMemoryGoogleToken(): string | null {
  return cachedAccessToken;
}
