"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
            setError(errorMessage(err, "Google से लॉगिन नहीं हो सका।"));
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
      email: /^\S+@\S+\.\S+$/.test(email) ? undefined : "सही ईमेल लिखिए।",
      password: password.length >= (mode === "login" ? 1 : 8) ? undefined : mode === "login" ? "पासवर्ड लिखिए।" : "कम से कम 8 अक्षर का पासवर्ड रखिए।",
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
      setError(errorMessage(err, "लॉगिन नहीं हो सका। फिर कोशिश करें।"));
    } finally {
      setSubmitting(false);
    }
  }

  const heading = mode === "login" ? "Login" : "New Account";

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-6 border-b-2 border-charcoal pb-2 font-heading text-headline-story">{heading}</h1>

      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && <Notice tone="error">{error}</Notice>}
        {mode === "register" && (
          <Field label="नाम">{(p) => <Input {...p} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        )}
        <Field label="ईमेल" error={errors.email}>
          {(p) => <Input {...p} type="email" autoComplete="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="पासवर्ड" error={errors.password}>
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" busy={submitting}>
          {mode === "login" ? "लॉगिन करें" : "खाता बनाएँ"}
        </Button>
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
        {mode === "login" ? "खाता नहीं है? नया खाता बनाएँ" : "खाता पहले से है? लॉगिन करें"}
      </Button>

      <div className="mt-4 flex justify-center" ref={googleButtonRef} />

      <p className="mt-4 text-center">
        <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">
          मुखपृष्ठ पर लौटें
        </Link>
      </p>
    </div>
  );
}
