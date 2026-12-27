import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { getFirebaseServices, isCloudSyncConfigured } from '../lib/firebase';

export interface AuthState {
  configured: boolean;
  loading: boolean;
  user: User | null;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
}

function mapAuthError(code: string | undefined): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    default:
      return 'Could not sign in right now. Please try again.';
  }
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isCloudSyncConfigured);

  useEffect(() => {
    if (!isCloudSyncConfigured) {
      setLoading(false);
      return;
    }
    const services = getFirebaseServices();
    if (!services) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(services.auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
    });
    return unsub;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const services = getFirebaseServices();
    if (!services) {
      return { ok: false, error: 'Cloud sync is not configured.' };
    }
    try {
      await signInWithEmailAndPassword(services.auth, email, password);
      return { ok: true };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : undefined;
      return { ok: false, error: mapAuthError(code) };
    }
  }, []);

  const signOut = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    await firebaseSignOut(services.auth);
  }, []);

  return {
    configured: isCloudSyncConfigured,
    loading,
    user,
    signIn,
    signOut,
  };
}
