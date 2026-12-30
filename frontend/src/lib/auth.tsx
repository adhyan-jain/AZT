"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, errorStatus, setCsrf } from "@/lib/api";

export type Role = "VIEWER" | "ADMIN";

export interface AuthUser {
  id: number;
  email: string;
  name: string | null;
  role: Role;
}

export interface Mfa {
  required: boolean;
  enrolled: boolean;
  verified: boolean;
}

export const owesMfa = (mfa: Mfa | null) => !!mfa?.required && !mfa.verified;

type Session = { user: AuthUser; mfa: Mfa; csrfToken: string };

interface AuthContextValue {
  user: AuthUser | null;
  mfa: Mfa | null;
  loading: boolean;
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const apply = useCallback((next: Session | null) => {
    setCsrf(next?.csrfToken ?? "");
    setSession(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<{ data: AuthUser; mfa: Mfa; csrfToken: string }>("/api/auth/me");
      apply({ user: res.data, mfa: res.mfa, csrfToken: res.csrfToken });
    } catch {
      apply(null);
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    // Earlier builds kept a bearer token here.
    window.localStorage.removeItem("azt_token");
    void Promise.resolve().then(refresh);
  }, [refresh]);

  const start = async (path: string, body: unknown) => apply(await api.post<Session>(path, body));

  async function logout() {
    try {
      await api.post("/api/auth/logout");
    } catch (err) {
      // 401: the session is already gone.
      if (errorStatus(err) !== 401) return window.alert("लॉगआउट नहीं हो सका। फिर कोशिश करें।");
    }
    apply(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        mfa: session?.mfa ?? null,
        loading,
        isAdmin: session?.user.role === "ADMIN",
        login: (email, password) => start("/api/auth/login", { email, password }),
        register: (email, password, name) => start("/api/auth/register", { email, password, name }),
        loginWithGoogle: (idToken) => start("/api/auth/google", { idToken }),
        refresh,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
