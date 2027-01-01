"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { errorMessage } from "@/lib/api";
import { owesMfa, useAuth } from "@/lib/auth";
import { afterLogin, loginPath } from "@/lib/next-path";
import { focusFirstInvalid } from "@/lib/use-unsaved";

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

export default function LoginClient({ next }: { next: string | null }) {
  const router = useRouter();
  const { login, register, loginWithGoogle, user, mfa, access } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const googleButtonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (user) {
      const destination = afterLogin(next, access.staff);
      router.replace(owesMfa(mfa) ? loginPath("/login/mfa", destination) : destination);
    }
  }, [user, mfa, access.staff, next, router]);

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
          } catch (err) {
            setError(errorMessage(err, "Could not log in with Google."));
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
    if (submitting) return;
    const found = {
      email: /^\S+@\S+\.\S+$/.test(email) ? undefined : "Enter a valid email address.",
      password: password.length >= (mode === "login" ? 1 : 8) ? undefined : mode === "login" ? "Enter your password." : "Choose a password of at least 8 characters.",
    };
    setErrors(found);
    setError("");
    if (found.email || found.password) return void focusFirstInvalid();
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, password, name);
      }
    } catch (err) {
      setError(errorMessage(err, "Could not log in. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const heading = mode === "login" ? "Login" : "New Account";

  return (
    <div className="public-page mx-auto max-w-md px-4">
      <h1 className="font-heading text-headline-lead">{heading}</h1>

      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && <Notice tone="error">{error}</Notice>}
        {mode === "register" && (
          <Field label="Name">{(p) => <Input {...p} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        )}
        <Field label="Email" error={errors.email}>
          {(p) => <Input {...p} type="email" autoComplete="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(p) => (
            <div className="relative">
              <Input
                {...p}
                type={shown ? "text" : "password"}
                className="pr-12"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center" aria-label="Show password" aria-pressed={shown} onClick={() => setShown(!shown)}>
                {shown ? <EyeOff aria-hidden size={18} /> : <Eye aria-hidden size={18} />}
              </button>
            </div>
          )}
        </Field>
        <Button type="submit" busy={submitting}>
          {mode === "login" ? "Log in" : "Create account"}
        </Button>
        {mode === "login" && <Link href="/contact" className="inline-flex min-h-11 items-center justify-center underline underline-offset-4">Forgot password? Contact us</Link>}
      </form>

      <Button
        variant="link"
        className="mt-2"
        onClick={() => {
          setMode(mode === "login" ? "register" : "login");
          setErrors({});
          setError("");
        }}
      >
        {mode === "login" ? "No account? Create one" : "Already have an account? Log in"}
      </Button>

      <div className="mt-4 flex justify-center" ref={googleButtonRef} />

      <p className="mt-4 text-center">
        <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Back to Home
        </Link>
      </p>
    </div>
  );
}
