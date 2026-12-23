import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, ApiError, clearAuth, getStoredToken, getStoredUser, storeAuth, TOKEN_KEY, USER_KEY } from '../api';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  signup: (name: string, email: string, password: string) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredUser()));

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    const token = getStoredToken();
    let active = true;
    const verify = async () => {
      try {
        const res = await api.me();
        if (active && token === getStoredToken()) setUser(res.user);
      } catch (err) {
        if (active && token === getStoredToken() && err instanceof ApiError && err.status === 401) {
          clearAuth();
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void verify();
    window.addEventListener('online', verify);
    return () => {
      active = false;
      window.removeEventListener('online', verify);
    };
  }, [user?.id]);

  useEffect(() => {
    const syncAccount = (event: StorageEvent) => {
      if (event.key === null || event.key === TOKEN_KEY || event.key === USER_KEY) {
        setUser(getStoredToken() ? getStoredUser() : null);
      }
    };
    window.addEventListener('storage', syncAccount);
    return () => window.removeEventListener('storage', syncAccount);
  }, []);

  const login = async (email: string, password: string): Promise<User> => {
    const res = await api.login({ email: email.trim(), password });
    storeAuth(res.token, res.user);
    setUser(res.user);
    return res.user;
  };

  const signup = async (name: string, email: string, password: string): Promise<User> => {
    const res = await api.signup({ name: name.trim(), email: email.trim(), password });
    storeAuth(res.token, res.user);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    clearAuth();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

