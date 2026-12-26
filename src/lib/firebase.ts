import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBR2naUUdmasLxiKTiPJMetT5F3eNEv6GM',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'billingmangement-ad723.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'billingmangement-ad723',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'billingmangement-ad723.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '573519856809',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:573519856809:web:d6e0b91c045b0f6cfd95b8',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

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
  };
}

export function isOfflineLikeError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('timed out')
  );
}

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function parseFirestoreErrorMessage(error: unknown): {
  isPermissionDenied: boolean;
  isOffline: boolean;
  message: string;
} {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  const isPermissionDenied =
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions');
  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (parsed.error) {
      return {
        isPermissionDenied:
          parsed.error.toLowerCase().includes('permission') || isPermissionDenied,
        isOffline: isOfflineLikeError(parsed.error),
        message: parsed.error,
      };
    }
  } catch {
    // Plain error message
  }
  return {
    isPermissionDenied,
    isOffline: isOfflineLikeError(raw),
    message: raw,
  };
}

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  permissionIssue: boolean;
  error?: string;
}> {
  if (!auth.currentUser) {
    return { connected: true, permissionIssue: false };
  }
  try {
    const token = await auth.currentUser.getIdToken();
    const res = await fetch('/api/firestore/doc/settings/shop_config', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 403) {
      return {
        connected: true,
        permissionIssue: true,
        error: 'Firestore rules denied access. Publish rules allowing authenticated users.',
      };
    }
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        connected: false,
        permissionIssue: false,
        error: json.error || `HTTP ${res.status}`,
      };
    }
    return { connected: true, permissionIssue: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { connected: false, permissionIssue: false, error: msg };
  }
}
