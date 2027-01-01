"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { staffOptions } from "@/components/admin/assignments";
import { Field, Select } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { AccessForm, ChangeRole, Rights, type Change } from "./AccessForms";
import { baseRoles, dateTime, effects, permissionLabel, roleLabel, scopeLabel, scopes, statuses, type Catalog, type Person, type Status } from "./people";
import type { Id, StaffOption } from "@/types/api";

type Props = {
  person: Person;
  catalog: Catalog;
  self: boolean;
  manageRole: boolean;
  onRecovery?: () => void;
  onChange: (change: Change) => void;
  onSaved: (message: string) => Promise<void>;
  version: number;
};

const transitionLabels = {
  ACTIVE: { label: "Restore account", text: "दोबारा लॉगिन करने पर खाता खुल जाएगा।" },
  SUSPENDED: { label: "Suspend account", text: "इस खाते से हर जगह लॉगआउट हो जाएगा।" },
  DEACTIVATED: { label: "Deactivate account", text: "इस खाते से लॉगिन बंद हो जाएगा।" },
};
const transitions: Record<Status, (keyof typeof transitionLabels)[]> = {
  INVITED: ["DEACTIVATED"],
  ACTIVE: ["SUSPENDED", "DEACTIVATED"],
  SUSPENDED: ["ACTIVE", "DEACTIVATED"],
  DEACTIVATED: ["ACTIVE"],
};

export default function PersonDetail({ person, catalog, self, manageRole, onRecovery, onChange, onSaved, version }: Props) {
  const [editingRole, setEditingRole] = useState(false);
  const [roleBusy, setRoleBusy] = useState(false);
  const member = person.name || person.email;
  const path = `/api/users/${person.id}`;
  const request = (title: string, text: string, action: (reason: string) => Promise<unknown>, success: string) =>
    onChange({
      title,
      text,
      label: title,
      run: async (reason) => { await action(reason); await onSaved(success); },
    });

  return (
    <div className="space-y-8">
      <section aria-labelledby="person-details" className="space-y-3">
        <h2 id="person-details" className="break-words font-heading text-section">{member}</h2>
        <p className="break-all">{person.email}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt>Status</dt><dd>{statuses[person.status]}</dd>
          <dt>Main role</dt><dd>{baseRoles[person.role]}</dd>
          <dt>Account created</dt><dd>{dateTime(person.createdAt)}</dd>
          <dt>Email verification</dt><dd>{person.emailVerified ? "Verified" : "Pending"}</dd>
          <dt>Two-step verification</dt><dd>{person.mfaEnrolled ? "Active" : "Inactive"}</dd>
        </dl>
        <p>{person.role === "ADMIN"
          ? "व्यवस्थापक को सभी अधिकार हैं। अतिरिक्त रोक इस भूमिका पर लागू नहीं होती।"
          : "पाठक प्रकाशित सामग्री पढ़ सकते हैं। नीचे दी गई भूमिकाएँ तय दायरे में अतिरिक्त अधिकार देती हैं। रोक को अनुमति से पहले माना जाता है।"}</p>
        {person.status !== "ACTIVE" && <p>यह खाता अभी लॉगिन नहीं कर सकता।</p>}
        <div className="flex flex-wrap gap-2">
          {manageRole && !self && (
            <Button variant="secondary" onClick={() => setEditingRole(true)}>
              {person.role === "ADMIN" ? "Remove admin role" : "Make admin"}
            </Button>
          )}
          {!self && transitions[person.status].map((status) => (
            <Button key={status} variant={status === "ACTIVE" ? "secondary" : "danger"} onClick={() => {
              const { label, text } = transitionLabels[status];
              request(label, text, (reason) => api.put("/api/users/status", { email: person.email, status, reason }), "खाते की स्थिति बदल गई।");
            }}>{transitionLabels[status].label}</Button>
          ))}
          {person.mfaEnrolled && (
            <Button variant="danger" onClick={() => request("Reset two-step verification",
              "पुराने कोड और लॉगिन हटेंगे। अगले लॉगिन पर नया सेट-अप करना होगा।",
              (reason) => api.post(`${path}/reset-mfa`, { reason }), "दो-चरणीय सत्यापन रीसेट हो गया।")}>
              Reset two-step verification
            </Button>
          )}
          <Button variant="danger" onClick={() => request("Sign out everywhere",
            "इस खाते से सभी उपकरणों पर दोबारा लॉगिन करना होगा।",
            (reason) => api.post(`${path}/revoke-sessions`, { reason }), "हर जगह लॉगआउट हो गया।")}>
            Sign out everywhere
          </Button>
        </div>
        {onRecovery && !self && person.status === "ACTIVE" && <details>
          <summary className="flex min-h-11 cursor-pointer items-center">More options</summary>
          <Button variant="secondary" onClick={onRecovery}>Create password reset link</Button>
        </details>}
      </section>

      <section aria-labelledby="grants" className="space-y-3 border-t border-border-dark pt-5">
        <h2 id="grants" className="font-heading text-section">Extra permissions</h2>
        {!person.grants.length ? <p>अभी कोई अतिरिक्त भूमिका या रोक नहीं है।</p> : (
          <ul className="divide-y divide-border border-y border-border">
            {person.grants.map((grant) => {
              const role = catalog.roles.find(({ key }) => key === grant.roleKey);
              return (
                <li key={grant.id} className="space-y-2 py-3">
                  <h3 className="font-semibold">
                    {effects[grant.effect]}: {grant.roleKey ? roleLabel(catalog, grant.roleKey) : permissionLabel(catalog, grant.permission)}
                  </h3>
                  <p>{scopeLabel(grant)}</p>
                  {grant.expiresAt && <p>Expires {dateTime(grant.expiresAt)}</p>}
                  {grant.reason && <p className="break-words">{grant.reason}</p>}
                  {role && <Rights role={role} catalog={catalog} />}
                  <Button variant="danger"
                    aria-label={grant.effect === "DENY" ? "Remove block" : "Remove permission"}
                    onClick={() => request(grant.effect === "DENY" ? "Remove block" : "Remove permission",
                      "चुने गए दायरे में यह बदलाव तुरंत लागू होगा।",
                      (reason) => api.delete(`/api/users/grants/${grant.id}`, { reason }), "बदलाव हटा दिया गया।")}>
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <h3 className="font-heading text-headline-list">Add a role or block</h3>
        {catalog.roles.length ? (
          <AccessForm mode="grant" catalog={catalog} onSubmit={async (input) => {
            await api.post(`${path}/grants`, input);
            await onSaved("बदलाव सहेजा गया।");
          }} />
        ) : <p>देने के लिए कोई भूमिका उपलब्ध नहीं है।</p>}
      </section>

      <TransferWork key={person.id} path={path} status={person.status} onSaved={onSaved} />
      <AccessHistory path={path} version={version} catalog={catalog} />
      <Dialog open={editingRole} onOpenChange={(open) => { if (!roleBusy) setEditingRole(open); }}>
        <DialogContent closeDisabled={roleBusy} title={person.role === "ADMIN" ? "Remove admin role" : "Make admin"}
          description={person.role === "ADMIN" ? "इस खाते की मुख्य भूमिका पाठक हो जाएगी।" : "इस खाते को सभी अधिकार मिलेंगे।"}>
          <ChangeRole person={person} onBusyChange={setRoleBusy} onDone={() => { setEditingRole(false); void onSaved("मुख्य भूमिका बदल गई।"); }} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Work = { stories: number; editions: number; people: StaffOption[] };

function TransferWork({ path, status, onSaved }: { path: string; status: Status; onSaved: Props["onSaved"] }) {
  const [work, setWork] = useState<Work>();
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `${path}/work-transfer`;

  async function load() {
    setBusy(true);
    setError("");
    setTarget("");
    try {
      setWork((await api.get<{ data: Work }>(url)).data);
    } catch (err) {
      setWork(undefined);
      setError(errorMessage(err, "सौंपे हुए काम नहीं मिले।"));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<{ data: Omit<Work, "people"> }>(url, { toUserId: Number(target) });
      await load();
      await onSaved(`${data.stories} खबरें और ${data.editions} अंक सौंप दिए गए।`);
    } catch (err) {
      setError(errorMessage(err, "काम नहीं सौंपा जा सका।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="transfer-work" className="space-y-3 border-t border-border-dark pt-5">
      <h2 id="transfer-work" className="font-heading text-section">Assigned work</h2>
      {error && <Notice tone="error">{error}</Notice>}
      <Button variant="secondary" busy={busy} onClick={() => void load()}>View open work</Button>
      {work && (!work.stories && !work.editions ? <p>कोई खुला काम नहीं है।</p> : <>
        <p>{work.stories} stories and {work.editions} अंक। {status === "DEACTIVATED" && "नया ज़िम्मेदार चुनें।"}</p>
        {!work.people.length ? <p>सभी काम लेने की अनुमति वाला कोई सक्रिय कर्मचारी नहीं मिला।</p> : (
          <form className="max-w-md space-y-3" onSubmit={(e) => { e.preventDefault(); if (target && !busy) void submit(); }}>
            <Field label="New assignee">
              {(p) => <Select {...p} value={target} options={staffOptions(work.people)} onValueChange={setTarget} disabled={busy} />}
            </Field>
            <Button type="submit" busy={busy} disabled={!target}>Transfer all open work</Button>
          </form>
        )}
      </>)}
    </section>
  );
}

type Entry = { id: Id; occurredAt: string; action: string; actorEmail: string | null; reason: string | null; diff: unknown };
type History = { data: Entry[]; nextCursor: string | null };
const eventLabels: Record<string, string> = {
  "work.transfer": "Transferred open work",
  "user.role.set": "Changed main role",
  "user.status.set": "Changed account status",
  "user.grant.add": "Added permission",
  "user.grant.revoke": "Removed permission",
  "user.mfa.reset": "Reset two-step verification",
  "user.sessions.revoke": "Signed out everywhere",
  "auth.invitation.accept": "Accepted invitation",
};
const diffLabels: Record<string, string> = {
  role: "Main role", status: "Status", roleKey: "Role", permission: "Permission",
  scopeType: "Scope", scopeId: "Scope ID", effect: "Changes", expiresAt: "Expires",
  unverifiedEmailOverride: "Email verification override", sessionsRevoked: "Ended sessions",
  from: "Before", to: "After", stories: "Stories", editions: "Issue", toUserId: "New assignee",
};

function diffText(diff: unknown, catalog: Catalog, field = ""): string {
  if (typeof diff === "boolean") return diff ? "Yes" : "No";
  if (typeof diff === "number") return String(diff);
  if (typeof diff === "string") {
    const labels: Record<string, string> = { ...baseRoles, ...statuses, ...effects };
    if (field === "roleKey") return roleLabel(catalog, diff);
    if (field === "permission") return permissionLabel(catalog, diff);
    if (field === "scopeType") return (scopes[diff as keyof typeof scopes] ?? "");
    if (field === "expiresAt" && Number.isFinite(Date.parse(diff))) return dateTime(diff);
    return labels[diff] ?? diff;
  }
  if (!diff || typeof diff !== "object" || Array.isArray(diff)) return "";
  return Object.entries(diff)
    .filter(([key]) => Object.hasOwn(diffLabels, key))
    .map(([key, value]) => {
      const text = diffText(value, catalog, key === "from" || key === "to" ? field : key);
      return text ? `${diffLabels[key]}: ${text}` : "";
    })
    .filter(Boolean)
    .join("; ");
}

function AccessHistory({ path, version, catalog }: { path: string; version: number; catalog: Catalog }) {
  const [history, setHistory] = useState<History>();
  const [error, setError] = useState<{ message: string; forbidden: boolean }>();
  const [busy, setBusy] = useState(false);

  const fetchHistory = useCallback(async (cursor?: string, signal?: AbortSignal) => {
    setBusy(true);
    setError(undefined);
    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const result = await api.get<History>(`${path}/access-history${query}`, { signal });
      if (!signal?.aborted) setHistory((current) => ({
        data: cursor ? [...(current?.data ?? []), ...result.data] : result.data,
        nextCursor: result.nextCursor,
      }));
    } catch (err) {
      if (!signal?.aborted) setError({
        message: errorMessage(err, "इतिहास नहीं मिला।"),
        forbidden: errorStatus(err) === 403,
      });
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [path]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return fetchHistory(undefined, controller.signal);
    });
    return () => controller.abort();
  }, [fetchHistory, version]);

  return (
    <section aria-labelledby="history" className="space-y-3 border-t border-border-dark pt-5">
      <h2 id="history" className="font-heading text-section">Permission history</h2>
      {error && (error.forbidden ? <NoAccess /> : <ErrorState message={error.message} onRetry={() => void fetchHistory()} />)}
      {!history && !error && <LoadingState />}
      {history && !history.data.length && !busy && !error && <EmptyState title="No recorded changes" />}
      {!!history?.data.length && (
        <ol className="divide-y divide-border border-y border-border">
          {history.data.map((entry) => {
            const diff = diffText(entry.diff, catalog);
            return (
              <li key={entry.id} className="space-y-1 break-words py-3">
                <h3 className="font-semibold">{eventLabels[entry.action] ?? "Permission changes"}</h3>
                <p className="text-meta text-muted"><time dateTime={entry.occurredAt}>{dateTime(entry.occurredAt)}</time>
                  {entry.actorEmail && `, ${entry.actorEmail}`}</p>
                {entry.reason && <p>Reason {entry.reason}</p>}
                {diff && <p>{diff}</p>}
              </li>
            );
          })}
        </ol>
      )}
      {history?.nextCursor && !error && (
        <Button variant="secondary" busy={busy} onClick={() => void fetchHistory(history.nextCursor!)}>
          Show more changes
        </Button>
      )}
    </section>
  );
}
