"use client";

import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { LoadingState, Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { owesMfa, useAuth } from "@/lib/auth";
import { afterLogin, loginPath } from "@/lib/next-path";

// The secret lives only in component state: never in the address, storage or a third-party request.
type Setup = { secret: string; qr: string };

export default function MfaClient() {
  const router = useRouter();
  const wanted = useSearchParams().get("next");
  const { user, mfa, access, loading, refresh, logout } = useAuth();
  const next = afterLogin(wanted, access.staff);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [kept, setKept] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (loading || codes) return;
    if (!user) router.replace(loginPath("/login", wanted));
    else if (!owesMfa(mfa)) router.replace(next);
  }, [loading, user, mfa, codes, next, wanted, router]);

  if (loading || !user || !mfa) return <LoadingState />;

  async function run(work: () => Promise<void>, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  const enrol = () =>
    run(async () => {
      const { data } = await api.post<{ data: { secret: string; otpauthUrl: string } }>("/api/auth/mfa/enrol", undefined, { stay: true });
      setSetup({ secret: data.secret, qr: await QRCode.toDataURL(data.otpauthUrl, { margin: 4, width: 240 }) });
    }, "सेट-अप शुरू नहीं हो सका।");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    if (!value) return setError("कोड लिखिए।");
    void run(async () => {
      if (mfa.enrolled) {
        await api.post("/api/auth/mfa/verify", recovery ? { recoveryCode: value } : { code: value }, { stay: true });
        await refresh();
      } else {
        const { data } = await api.post<{ data: { recoveryCodes: string[] } }>("/api/auth/mfa/confirm", { code: value }, { stay: true });
        setCodes(data.recoveryCodes);
      }
      setCode("");
    }, "कोड जाँचा नहीं जा सका।");
  };

  if (codes) {
    const text = codes.join("\n");
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="warning">ये बचाव कोड केवल इसी बार दिखेंगे। फ़ोन खो जाए तो इन्हीं से लॉगिन होगा। हर कोड एक बार चलता है।</Notice>
        <ul className="border border-border bg-paper p-4 font-mono">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setError("कॉपी नहीं हो सका। कोड चुनकर कॉपी करें।"))}>
            {copied ? "कॉपी हो गया" : "सब कॉपी करें"}
          </Button>
          <Button asChild variant="secondary">
            <a href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download="azt-recovery-codes.txt">
              फ़ाइल डाउनलोड करें
            </a>
          </Button>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <Checkbox label="मैंने ये कोड सुरक्षित जगह रख लिए हैं" checked={kept} onCheckedChange={(v) => setKept(v === true)} />
        <Button
          disabled={!kept}
          busy={busy}
          onClick={() => void run(async () => {
            await refresh();
            setCodes(null);
          }, "आगे नहीं बढ़ सके। फिर कोशिश करें।")}
        >
          आगे बढ़ें
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}

      {!mfa.enrolled && !setup && (
        <>
          <p>संपादन के लिए पासवर्ड के साथ एक और कोड ज़रूरी है। फ़ोन में कोई ऑथेंटिकेटर ऐप रखें, फिर शुरू करें।</p>
          <Button busy={busy} onClick={enrol}>
            सेट-अप शुरू करें
          </Button>
        </>
      )}

      {!mfa.enrolled && setup && (
        <>
          <p>1. ऑथेंटिकेटर ऐप से यह चौकोर कोड स्कैन करें।</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URL drawn in this browser */}
          <img src={setup.qr} alt="ऑथेंटिकेटर ऐप के लिए QR कोड" width={240} height={240} className="self-center border border-border-dark" />
          <p>स्कैन न हो तो ऐप में यह कुंजी टाइप करें:</p>
          <p className="border border-border bg-paper p-3 text-center font-mono break-all">{setup.secret.match(/.{1,4}/g)?.join(" ")}</p>
          <p>2. ऐप में जो 6 अंक दिखें, वे यहाँ लिखें।</p>
        </>
      )}

      {(mfa.enrolled || setup) && (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field label={recovery ? "बचाव कोड" : "6 अंकों का कोड"} help={recovery ? "सेट-अप के समय मिला कोई एक कोड।" : "ऑथेंटिकेटर ऐप में देखें।"}>
            {(p) => (
              <Input
                {...p}
                value={code}
                autoFocus
                spellCheck={false}
                autoComplete="one-time-code"
                inputMode={recovery ? "text" : "numeric"}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" busy={busy}>
            {mfa.enrolled ? "जाँचें और आगे बढ़ें" : "पुष्टि करें"}
          </Button>
        </form>
      )}

      {mfa.enrolled && (
        <Button
          variant="link"
          onClick={() => {
            setRecovery(!recovery);
            setCode("");
            setError("");
          }}
        >
          {recovery ? "ऐप वाला कोड लिखें" : "फ़ोन पास में नहीं? बचाव कोड लिखें"}
        </Button>
      )}
      <Button variant="link" onClick={logout}>
        लॉगआउट
      </Button>
    </div>
  );
}
