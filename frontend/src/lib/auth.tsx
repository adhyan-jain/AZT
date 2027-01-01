"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, errorStatus, sessionExpiredEvent, setCsrf } from "@/lib/api";
import { clearStoryCopies, storyCopyStorage } from "@/lib/unsent-story";
import { owesMfa, sessionAccess, type Access, type Mfa, type Role } from "@/lib/auth-access";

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
  expired: boolean;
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
  const [expired, setExpired] = useState(false);
  const previous = useRef<number | undefined>(undefined);
  const previousMfa = useRef(false);
  const revision = useRef(0);

  const apply = useCallback((next: Session | null) => {
    if (previous.current !== undefined && previous.current !== next?.user.id) {
      clearStoryCopies(storyCopyStorage());
    }
    previous.current = next?.user.id;
    previousMfa.current = owesMfa(next?.mfa ?? null);
    setCsrf(next?.csrfToken ?? "");
    setExpired(false);
    setSession(next);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    const version = ++revision.current;
    try {
      const current = await readMe();
      if (version !== revision.current) return;
      if (previous.current === current.user.id && !previousMfa.current && owesMfa(current.mfa)
        && window.location.pathname.startsWith("/admin")) {
        setSession(current);
        setCsrf("");
        setExpired(true);
      } else apply(current);
    } catch (err) {
      if (version === revision.current) {
        if (errorStatus(err) === 401 && previous.current !== undefined && window.location.pathname.startsWith("/admin")) {
          setCsrf("");
          setExpired(true);
        } else if (errorStatus(err) === 401) apply(null);
        setLoading(false);
      }
    }
  }, [apply]);

  useEffect(() => {
    // Earlier builds kept a bearer token here.
    try { window.localStorage.removeItem("azt_token"); } catch {}
    const recheck = () => { void refresh(); };
    const signout = (event: StorageEvent) => {
      if (event.key !== "azt-signed-out") return;
      clearStoryCopies(storyCopyStorage());
      ++revision.current;
      apply(null);
    };
    window.addEventListener(sessionExpiredEvent, recheck);
    window.addEventListener("storage", signout);
    void Promise.resolve().then(refresh);
    return () => {
      window.removeEventListener(sessionExpiredEvent, recheck);
      window.removeEventListener("storage", signout);
    };
  }, [apply, refresh]);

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
      if (errorStatus(err) !== 401) return window.alert("Could not log out. Please try again.");
    }
    ++revision.current;
    clearStoryCopies(storyCopyStorage());
    try { window.localStorage.setItem("azt-signed-out", String(Date.now())); } catch {}
    apply(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        mfa: session?.mfa ?? null,
        access: sessionAccess(session?.user.role ?? "VIEWER", session?.access),
        loading,
        expired,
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
