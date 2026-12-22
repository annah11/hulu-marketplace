"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, authApi, onSessionChange, refreshSession, setAccessToken } from "./api";
import type { Session, User, UserRole } from "./types";
import { useI18n } from "./i18n";

interface AuthValue {
  user: User | null;
  /** True until the first session restore attempt finishes. */
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: Record<string, unknown>) => Promise<User>;
  logout: () => Promise<void>;
  /** Re-read the user from `/users/me` (after profile or seller-status changes). */
  reload: () => Promise<void>;
  applySession: (session: Session) => void;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();
  const { setLang } = useI18n();

  const applySession = useCallback((session: Session) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
  }, []);

  useEffect(() => {
    const off = onSessionChange((session) => setUser(session?.user ?? null));
    refreshSession().finally(() => setLoading(false));
    return () => {
      off();
    };
  }, []);

  const reload = useCallback(async () => {
    try {
      setUser(await api<User>("/users/me"));
    } catch {
      // Keep the current state; the next request will surface the error.
    }
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await authApi.login(email, password);
      applySession(session);
      setLang(session.user.preferredLanguage);
      queryClient.invalidateQueries();
      return session.user;
    },
    [applySession, queryClient, setLang],
  );

  const register = useCallback(
    async (input: Record<string, unknown>) => {
      const session = await authApi.register(input);
      applySession(session);
      queryClient.invalidateQueries();
      return session.user;
    },
    [applySession, queryClient],
  );

  const logout = useCallback(async () => {
    await authApi.logout();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      login,
      register,
      logout,
      reload,
      applySession,
      hasRole: (...roles) => !!user && roles.includes(user.role),
    }),
    [user, loading, login, register, logout, reload, applySession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
