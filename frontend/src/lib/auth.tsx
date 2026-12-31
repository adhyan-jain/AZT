"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, errorStatus, setCsrf } from "@/lib/api";
import { sessionAccess, type Access, type Mfa, type Role } from "@/lib/auth-access";

export { owesMfa } from "@/lib/auth-access";

export interface AuthUser {
  id: number;
  email: string;
  name: string | null;
  role: Role;
}

type Session = { user: AuthUser; mfa: Mfa; csrfToken: string; access?: Access };
type Me = Omit<Session, "user"> & { data: AuthUser };

interface AuthContextValue {
  user: AuthUser | null;
  mfa: Mfa | null;
  access: Access;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  acceptInvitation: (input: { token: string; name?: string; password: string }) => Promise<Session>;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const readMe = async (): Promise<Session> => {
  const { data: user, ...rest } = await api.get<Me>("/api/auth/me");
  return { user, ...rest };
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const revision = useRef(0);

  const apply = useCallback((next: Session | null) => {
    setCsrf(next?.csrfToken ?? "");
    setSession(next);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    const version = ++revision.current;
    try {
      const current = await readMe();
      if (version === revision.current) apply(current);
    } catch (err) {
      if (version === revision.current) {
        if (errorStatus(err) === 401) apply(null);
        else setLoading(false);
      }
    }
  }, [apply]);

  useEffect(() => {
    // Earlier builds kept a bearer token here.
    window.localStorage.removeItem("azt_token");
    void Promise.resolve().then(refresh);
  }, [refresh]);

  const start = async (path: string, body: unknown) => {
    const signedIn = await api.post<Session>(path, body);
    ++revision.current;
    const current = signedIn.access ? signedIn : await readMe().catch(() => signedIn);
    ++revision.current;
    apply(current);
    return current;
  };

  async function logout() {
    try {
      await api.post("/api/auth/logout");
    } catch (err) {
      if (errorStatus(err) !== 401) return window.alert("लॉगआउट नहीं हो सका। फिर कोशिश करें।");
    }
    ++revision.current;
    apply(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        mfa: session?.mfa ?? null,
        access: sessionAccess(session?.user.role ?? "VIEWER", session?.access),
        loading,
        login: async (email, password) => { await start("/api/auth/login", { email, password }); },
        register: async (email, password, name) => { await start("/api/auth/register", { email, password, name }); },
        loginWithGoogle: async (idToken) => { await start("/api/auth/google", { idToken }); },
        acceptInvitation: (input) => start("/api/auth/invitations/accept", input),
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
