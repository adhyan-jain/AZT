"use client";

import { Lock, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface AdminUser {
  id: number;
  email: string;
  name: string | null;
  role: "ADMIN" | "VIEWER";
}

const roles = { ADMIN: "संपादक", VIEWER: "पाठक" };

function AddPerson({ onDone }: { onDone: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Set when the server says nobody has proven this address: the admin must vouch, with a reason. */
  const [vouch, setVouch] = useState("");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("सही ईमेल लिखिए।");
    if (vouch && !reason.trim()) return setReasonError("वजह लिखना ज़रूरी है।");
    setBusy(true);
    try {
      await api.put("/api/users/role", {
        email: email.trim(),
        role: "ADMIN",
        ...(vouch && { overrideUnverifiedEmail: true, reason: reason.trim() }),
      });
      onDone(email.trim());
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { requires?: string } | undefined) : undefined;
      const message = errorMessage(err, "अनुमति नहीं दी जा सकी।");
      if (details?.requires === "overrideUnverifiedEmail") setVouch(message);
      else setError(message);
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Field label="ईमेल" error={error}>
        {(p) => (
          <Input
            {...p}
            type="email"
            autoComplete="off"
            spellCheck={false}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError("");
              setVouch("");
            }}
          />
        )}
      </Field>
      {vouch && (
        <>
          <p role="alert" className="text-meta font-semibold">
            {vouch}
          </p>
          <Field label="वजह" error={reasonError}>
            {(p) => (
              <Textarea
                {...p}
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonError("");
                }}
              />
            )}
          </Field>
        </>
      )}
      <Button type="submit" busy={busy}>
        {vouch ? "फिर भी संपादक बनाएँ" : "संपादक बनाएँ"}
      </Button>
    </form>
  );
}

export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [doomed, setDoomed] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(
    () =>
      api.get<{ data: AdminUser[] }>("/api/users").then(
        (res) => {
          setUsers(res.data);
          setError("");
          setState("ready");
        },
        (err) => {
          setError(errorMessage(err, "लोगों की सूची लोड नहीं हो सकी।"));
          setState("ready");
        },
      ),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function revoke() {
    if (!doomed) return;
    setBusy(true);
    try {
      await api.put("/api/users/role", { email: doomed.email, role: "VIEWER" });
      toast({ message: "संपादन की अनुमति हटा दी गई" });
      await load();
    } catch (err) {
      toast({ message: errorMessage(err, "अनुमति हटाई नहीं जा सकी।") });
    } finally {
      setBusy(false);
      setDoomed(null);
    }
  }

  const columns: Column<AdminUser>[] = [
    {
      label: "नाम",
      plain: true,
      cell: (u) => (
        <>
          <span className="block font-bold">{u.name || u.email}</span>
          {u.name && <span className="block break-all text-meta text-muted">{u.email}</span>}
        </>
      ),
    },
    { label: "काम", cell: (u) => roles[u.role] },
    {
      label: "बदलाव",
      plain: true,
      cell: (u) =>
        u.id === me?.id ? (
          <span className="inline-flex items-center gap-1.5 text-meta text-muted">
            <Lock aria-hidden className="size-4" /> यह आप हैं
          </span>
        ) : u.role === "ADMIN" ? (
          <Button variant="text" onClick={() => setDoomed(u)} aria-label={`${u.name || u.email} की अनुमति हटाएँ`}>
            हटाएँ
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader title="लोग और अनुमति" text="जिसे जोड़ना है उसका खाता पहले से बना होना चाहिए।">
        <Button onClick={() => setAdding(true)}>
          <Plus aria-hidden className="size-5" /> व्यक्ति जोड़ें
        </Button>
      </PageHeader>
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <DataTable caption="लोग और उनकी अनुमति" columns={columns} rows={users} rowKey={(u) => u.id} state={state} empty={{ title: "अभी कोई नहीं है" }} />
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="व्यक्ति जोड़ें">
          <AddPerson
            onDone={(email) => {
              setAdding(false);
              toast({ message: `${email} अब संपादक हैं` });
              void load();
            }}
          />
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!doomed}
        title="अनुमति हटाएँ?"
        text={`${doomed?.email} अब खबरें और अंक नहीं बदल सकेंगे।`}
        confirmLabel="अनुमति हटाएँ"
        busy={busy}
        onConfirm={revoke}
        onClose={() => setDoomed(null)}
      />
    </>
  );
}
