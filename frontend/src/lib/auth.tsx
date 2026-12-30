"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import { api, getToken, setToken, clearToken } from "@/lib/api";

export type Role = "VIEWER" | "ADMIN";

export interface AuthUser {
  id: number;
  email: string;
  name: string | null;
  role: Role;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<{ data: AuthUser }>("/api/auth/me");
      setUser(res.data);
    } catch {
      clearToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadMe);
  }, [loadMe]);

  async function login(email: string, password: string) {
    const res = await api.post<{ token: string; user: AuthUser }>(
      "/api/auth/login",
      { email, password },
    );
    setToken(res.token);
    setUser(res.user);
  }

  async function register(email: string, password: string, name?: string) {
    const res = await api.post<{ token: string; user: AuthUser }>(
      "/api/auth/register",
      { email, password, name },
    );
    setToken(res.token);
    setUser(res.user);
  }

  async function loginWithGoogle(idToken: string) {
    const res = await api.post<{ token: string; user: AuthUser }>(
      "/api/auth/google",
      { idToken },
    );
    setToken(res.token);
    setUser(res.user);
  }

  function logout() {
    clearToken();
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAdmin: user?.role === "ADMIN",
        login,
        register,
        loginWithGoogle,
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
