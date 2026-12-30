"use client";

import { errorMessage } from "@/lib/api";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
          renderButton(parent: HTMLElement, options: { theme: string; size: string; width: number }): void;
        };
      };
    };
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { login, register, loginWithGoogle, user } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const googleButtonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (user) {
      router.replace("/");
    }
  }, [user, router]);

  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) return;

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (!window.google || !googleButtonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response: { credential: string }) => {
          try {
            setError("");
            await loginWithGoogle(response.credential);
            router.replace("/");
          } catch (err) {
            setError(errorMessage(err, "Google sign-in failed"));
          }
        },
      });
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        width: 320,
      });
    };
    document.body.appendChild(script);

    return () => {
      document.body.removeChild(script);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, password, name);
      }
      router.replace("/");
    } catch (err) {
      setError(errorMessage(err, "Something went wrong. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-10">
      <nav className="text-sm text-muted mb-4">
        <Link href="/" className="hover:text-newspaper-red">
          ← Home
        </Link>
      </nav>
      <h1 className="font-heading text-2xl font-bold text-charcoal mb-6">
        {mode === "login" ? "Log In" : "Create Account"}
      </h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "register" && (
          <div>
            <label htmlFor="name" className="block text-sm font-semibold text-charcoal mb-1">
              Name
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
            />
          </div>
        )}

        <div>
          <label htmlFor="email" className="block text-sm font-semibold text-charcoal mb-1">
            Email *
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
          />
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-semibold text-charcoal mb-1">
            Password *
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
          />
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-newspaper-red text-white px-6 py-2.5 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors disabled:opacity-50"
        >
          {submitting ? "Please wait..." : mode === "login" ? "Log In" : "Create Account"}
        </button>
      </form>

      <p className="text-sm text-muted mt-4 text-center">
        {mode === "login" ? (
          <>
            Don&apos;t have an account?{" "}
            <button type="button" className="text-newspaper-red hover:underline" onClick={() => setMode("register")}>
              Create new account
            </button>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <button type="button" className="text-newspaper-red hover:underline" onClick={() => setMode("login")}>
              Log In
            </button>
          </>
        )}
      </p>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted">or</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <div className="flex justify-center" ref={googleButtonRef} />

      <p className="text-center mt-6">
        <Link href="/" className="text-sm text-muted hover:text-newspaper-red">
          ← Back to Home
        </Link>
      </p>
    </div>
  );
}
