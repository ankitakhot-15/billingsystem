import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as fbSignOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, testFirestoreConnection, parseFirestoreErrorMessage } from '../lib/firebase';
import { getUserProfile, saveUserProfile } from '../services/firestoreService';
import type { AppUser, UserRole } from '../types';

interface AuthContextValue {
  firebaseUser: User | null;
  appUser: AppUser | null;
  authReady: boolean;
  dbStatus: 'checking' | 'connected' | 'permission_error' | 'offline';
  dbError: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string, role?: UserRole) => Promise<void>;
  sendReset: (email: string) => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dbStatus, setDbStatus] = useState<AuthContextValue['dbStatus']>('checking');
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
    testFirestoreConnection().then((res) => {
      if (res.connected && !res.permissionIssue) {
        setDbStatus('connected');
      } else if (res.permissionIssue) {
        setDbStatus('permission_error');
        setDbError(res.error || 'Firestore rules require authentication or rule setup.');
      } else {
        setDbStatus('offline');
        setDbError(res.error || 'Unable to reach Firestore.');
      }
    });
  }, []);

  const hydrateUserProfile = async (user: User): Promise<AppUser> => {
    try {
      const existing = await getUserProfile(user.uid);
      if (existing) {
        return existing;
      }
      const fresh: AppUser = {
        id: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'Admin',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
      };
      void saveUserProfile(fresh).catch(() => {
        // Ignore if offline or rules temporarily block user doc creation
      });
      return fresh;
    } catch (err) {
      const parsed = parseFirestoreErrorMessage(err);
      if (parsed.isPermissionDenied) {
        setDbStatus('permission_error');
        setDbError(parsed.message);
      }
      return {
        id: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'Admin',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
      };
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const profile = await hydrateUserProfile(user);
        setAppUser(profile);
      } else {
        setAppUser(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const login = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const profile = await hydrateUserProfile(cred.user);
    setAppUser(profile);
  };

  const register = async (
    email: string,
    password: string,
    displayName: string,
    role: UserRole = 'admin'
  ) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: displayName.trim() });
    const profile: AppUser = {
      id: cred.user.uid,
      email: email.trim(),
      displayName: displayName.trim(),
      role,
      active: true,
      createdAt: new Date().toISOString(),
    };
    try {
      await saveUserProfile(profile);
    } catch (err) {
      const parsed = parseFirestoreErrorMessage(err);
      if (parsed.isPermissionDenied) {
        setDbStatus('permission_error');
        setDbError(parsed.message);
      }
    }
    setAppUser(profile);
  };

  const sendReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const changePassword = async (newPassword: string) => {
    if (!auth.currentUser) throw new Error('Not signed in.');
    await updatePassword(auth.currentUser, newPassword);
  };

  const updateDisplayName = async (name: string) => {
    if (!auth.currentUser || !appUser) throw new Error('Not signed in.');
    await updateProfile(auth.currentUser, { displayName: name.trim() });
    const updated: AppUser = {
      ...appUser,
      displayName: name.trim(),
      updatedAt: new Date().toISOString(),
    };
    await saveUserProfile(updated);
    setAppUser(updated);
  };

  const logout = async () => {
    await fbSignOut(auth);
    setAppUser(null);
  };

  const refreshProfile = async () => {
    if (!auth.currentUser) return;
    const p = await hydrateUserProfile(auth.currentUser);
    setAppUser(p);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        appUser,
        authReady,
        dbStatus,
        dbError,
        login,
        register,
        sendReset,
        changePassword,
        updateDisplayName,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
