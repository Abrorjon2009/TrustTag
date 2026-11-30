import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { api, setAuthToken } from '../api/client';
import { readItem, writeItem, removeItem } from './sessionStorage';
import {
  registerForPushNotifications,
  unregisterPushNotifications,
} from '../utils/pushNotifications';

interface AuthContextType {
  currentUser: User | null;
  users: User[];
  token: string | null;
  setCurrentUser: (user: User | null) => void;
  loginWithToken: (user: User, token: string) => Promise<void>;
  logout: () => void;
  switchUser: (userId: string) => void;
  refreshUsers: () => Promise<void>;
  refreshCurrentUser: () => Promise<void>;
  isLoading: boolean;
}

const STORAGE_KEY_TOKEN = 'trusttag_auth_token';
const STORAGE_KEY_USER = 'trusttag_auth_user';

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  users: [],
  token: null,
  setCurrentUser: () => {},
  loginWithToken: async () => {},
  logout: () => {},
  switchUser: () => {},
  refreshUsers: async () => {},
  refreshCurrentUser: async () => {},
  isLoading: true,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = async () => {
    setAuthToken(null);
    setTokenState(null);
    setCurrentUser(null);
    await Promise.all([removeItem(STORAGE_KEY_TOKEN), removeItem(STORAGE_KEY_USER)]);
  };

  // Restore saved session on launch (web: localStorage, native: SecureStore)
  const restoreSession = async () => {
    try {
      const savedToken = await readItem(STORAGE_KEY_TOKEN);
      if (!savedToken) return;

      setAuthToken(savedToken);
      setTokenState(savedToken);

      // Show the cached profile immediately (works offline), then verify.
      const savedUserStr = await readItem(STORAGE_KEY_USER);
      if (savedUserStr) {
        try {
          setCurrentUser(JSON.parse(savedUserStr));
        } catch {
          await removeItem(STORAGE_KEY_USER);
        }
      }

      try {
        const me = await api.getMe();
        if (me) {
          setCurrentUser(me);
          await writeItem(STORAGE_KEY_USER, JSON.stringify(me));
        }
      } catch (e: any) {
        // 401/403 = token expired, revoked or account banned/deleted: drop it.
        // Anything else (offline, 5xx) keeps the cached session.
        if (e?.status === 401 || e?.status === 403) {
          await clearSession();
        } else if (!savedUserStr) {
          // No cached profile and the server is unreachable: nothing to show.
          console.log('Session restore: server unreachable, will stay logged out');
          setAuthToken(null);
          setTokenState(null);
        }
      }
    } catch (err) {
      console.error('Failed to restore session:', err);
    }
  };

  const fetchUsers = async () => {
    try {
      const data = await api.getUsers();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err: any) {
      // 403 in production: the demo account switcher is disabled, not an error.
      setUsers([]);
      if (err?.status !== 403) console.error('Failed to load users:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    restoreSession().then(() => {
      fetchUsers();
    });
  }, []);

  const loginWithToken = async (user: User, newToken: string) => {
    setAuthToken(newToken);
    setTokenState(newToken);
    setCurrentUser(user);

    await writeItem(STORAGE_KEY_TOKEN, newToken);
    await writeItem(STORAGE_KEY_USER, JSON.stringify(user));
  };

  // Register this device for pushes whenever a session starts (login or restore).
  useEffect(() => {
    if (token) void registerForPushNotifications();
  }, [token]);

  const logout = () => {
    // Fires the request with the current token before clearSession drops it.
    unregisterPushNotifications();
    void clearSession();
  };

  const refreshCurrentUser = async () => {
    if (!currentUser) return;
    try {
      const fresh = await api.getMe();
      if (fresh) {
        setCurrentUser(fresh);
        await writeItem(STORAGE_KEY_USER, JSON.stringify(fresh));
      }
    } catch (e: any) {
      if (e?.status === 401 || e?.status === 403) {
        await clearSession();
        return;
      }
      console.error('Failed to refresh user profile:', e);
    }
  };

  const switchUser = async (userId: string) => {
    const found = users.find((u) => u.id === userId);
    if (found) {
      try {
        const authRes = await api.demoLogin(found.id);
        if (authRes?.token && authRes?.user) {
          await loginWithToken(authRes.user, authRes.token);
          return;
        }
      } catch (e) {
        // Fallback if demoLogin unavailable
        if (found.phoneNumber) {
          try {
            const authRes = await api.verifyOtp(found.phoneNumber, '123456');
            if (authRes?.token) {
              await loginWithToken(authRes.user, authRes.token);
              return;
            }
          } catch {}
        }
      }
      setCurrentUser(found);
      await writeItem(STORAGE_KEY_USER, JSON.stringify(found));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        users,
        token,
        setCurrentUser,
        loginWithToken,
        logout,
        switchUser,
        refreshUsers: fetchUsers,
        refreshCurrentUser,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
