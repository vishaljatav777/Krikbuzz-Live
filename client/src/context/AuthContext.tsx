import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, clearAuth, getStoredUser, storeAuth } from '../api';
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
    void api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => {
        clearAuth();
        setUser(null);
      })
      .finally(() => setLoading(false));
    // Verify persisted token once on boot
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

