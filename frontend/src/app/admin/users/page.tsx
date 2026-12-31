"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DataTable, EmptyState, ErrorState, LoadingState, NoAccess, PageHeader, type Column } from "@/components/admin/page-parts";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AccessForm, ChangeDialog, ChangeRole, type Change } from "./AccessForms";
import PersonDetail from "./PersonDetail";
import { baseRoles, dateTime, roleLabel, scopeLabel, statuses, type Catalog, type Invitation, type Person } from "./people";
import type { Id } from "@/types/api";

type People = { people: Person[]; catalog: Catalog; invitations: Invitation[] };
type InviteLink = { url: string; expiresAt: string };

export default function AdminUsersPage() {
  const { user: me, access, refresh } = useAuth();
  const toast = useToast();
  const [snapshot, setSnapshot] = useState<People>();
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<{ message: string; forbidden: boolean }>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [role, setRole] = useState("all");
  const [selected, setSelected] = useState<Id | null>(null);
  const [dialog, setDialog] = useState<"invite" | "promote" | "recovery" | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [link, setLink] = useState<InviteLink | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const detailHeading = useRef<HTMLDivElement>(null);
  const listHeading = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const changeOpener = useRef<HTMLElement | null>(null);
  const returnedToList = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError(undefined);
    try {
      const [people, catalog, invitations] = await Promise.all([
        api.get<{ data: Person[] }>("/api/users", { signal }),
        api.get<{ data: Catalog }>("/api/users/roles", { signal }),
        api.get<{ data: Invitation[] }>("/api/users/invitations", { signal }),
      ]);
      if (!signal?.aborted) {
        setSnapshot({ people: people.data, catalog: catalog.data, invitations: invitations.data });
        setVersion((value) => value + 1);
      }
    } catch (err) {
      if (!signal?.aborted) {
        const forbidden = errorStatus(err) === 403;
        setError({ message: errorMessage(err, "लोगों की जानकारी नहीं मिली।"), forbidden });
        if (forbidden || errorStatus(err) === 401) setSnapshot(undefined);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return load(controller.signal);
    });
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (selected !== null) detailHeading.current?.focus();
    else if (returnedToList.current) {
      listHeading.current?.focus();
      returnedToList.current = false;
    }
  }, [selected]);

  async function saved(message: string) {
    toast({ message });
    await Promise.all([load(), refresh()]);
  }

  const current = snapshot?.people.find((person) => person.id === selected);
  const catalog = snapshot?.catalog;
  const canSetRole = me?.role === "ADMIN" || access.permissions.includes("role.manage");
  const canPromote = me?.role === "ADMIN";

  function closeDialog() {
    setDialog(null);
    setLink(null);
  }

  function openDialog(type: "invite" | "promote", trigger: HTMLElement) {
    opener.current = trigger;
    setDialog(type);
  }

  function ask(change: Change) {
    changeOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setChange(change);
  }

  const rows = (snapshot?.people ?? []).filter((person) =>
    (status === "all" || person.status === status) &&
    (role === "all" || person.role === role || person.grants.some((grant) => grant.effect === "ALLOW" && grant.roleKey === role)) &&
    `${person.name ?? ""} ${person.email}`.normalize("NFC").toLowerCase().includes(search.trim().normalize("NFC").toLowerCase()),
  );
  const columns: Column<Person>[] = [
    {
      label: "नाम", plain: true, cell: (person) => (
        <>
          <strong className="block break-words">{person.name || person.email}</strong>
          {person.name && <span className="block break-all text-meta text-muted">{person.email}</span>}
        </>
      ),
    },
    { label: "स्थिति", cell: (person) => statuses[person.status] },
    {
      label: "भूमिका", cell: (person) => (
        <>{baseRoles[person.role]}
          {catalog && [...new Set(person.grants.filter(({ effect }) => effect === "ALLOW").map(({ roleKey }) => roleKey))]
            .filter(Boolean).map((key) => <span key={key} className="block text-meta">{roleLabel(catalog, key)}</span>)}
        </>
      ),
    },
    {
      label: "खाता", plain: true, cell: (person) => (
        <Button variant="text" aria-label={`${person.name || person.email} का खाता देखें`} onClick={() => {
          returnedToList.current = true;
          setSelected(person.id);
        }}>खाता देखें</Button>
      ),
    },
  ];
  const pending = snapshot?.invitations.filter((invitation) => invitation.status === "PENDING") ?? [];

  return (
    <>
      <div tabIndex={-1} ref={listHeading}>
        <PageHeader title="People and Access">
          {catalog && !current && (
            <>
              {catalog.roles.length > 0 && <Button onClick={(event) => openDialog("invite", event.currentTarget)}>निमंत्रण बनाएँ</Button>}
              {canPromote && <Button variant="secondary" onClick={(event) => openDialog("promote", event.currentTarget)}>व्यवस्थापक बनाएँ</Button>}
            </>
          )}
        </PageHeader>
      </div>
      {error && (error.forbidden ? <NoAccess /> : <ErrorState message={error.message} onRetry={() => void load()} />)}
      {!snapshot && !error && <LoadingState />}
      {current && catalog ? (
        <div tabIndex={-1} ref={detailHeading}>
          <Button className="mb-3" variant="link" onClick={() => setSelected(null)}>लोगों की सूची</Button>
          <PersonDetail key={current.id} person={current} catalog={catalog} self={String(current.id) === String(me?.id)}
            manageRole={canSetRole} onRecovery={me?.role === "ADMIN" ? () => ask({
              title: "पासवर्ड बदलने का लिंक बनाएँ",
              text: "यह लिंक 30 मिनट में खत्म हो जाएगा। इसे खाते वाले व्यक्ति को दें।",
              label: "लिंक बनाएँ",
              run: async (reason) => {
                const { data } = await api.post<{ data: { token: string; expiresAt: string } }>(
                  `/api/users/${current.id}/recovery`, { reason });
                opener.current = changeOpener.current;
                setLink({ url: `${window.location.origin}/recover#${data.token}`, expiresAt: data.expiresAt });
                setDialog("recovery");
              },
            }) : undefined} onChange={ask} onSaved={saved} version={version} />
        </div>
      ) : snapshot && catalog && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 *:first:col-span-2 sm:grid-cols-3 sm:*:first:col-span-1">
            <Field label="नाम या ईमेल खोजें">
              {(p) => <Input {...p} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />}
            </Field>
            <Field label="स्थिति">
              {(p) => <Select {...p} value={status} onValueChange={setStatus}
                options={[{ value: "all", label: "सभी स्थितियाँ" }, ...Object.entries(statuses).map(([value, label]) => ({ value, label }))]} />}
            </Field>
            <Field label="भूमिका">
              {(p) => <Select {...p} value={role} onValueChange={setRole}
                options={[{ value: "all", label: "सभी भूमिकाएँ" }, ...Object.entries(baseRoles).map(([value, label]) => ({ value, label })),
                  ...catalog.roles.map((option) => ({ value: option.key, label: option.labelHi }))]} />}
            </Field>
          </div>
          <DataTable caption="लोग और उनकी अनुमति" columns={columns} rows={rows} rowKey={(person) => person.id}
            empty={{ title: snapshot.people.length ? "खोज से कोई खाता नहीं मिला" : "अभी कोई खाता नहीं है" }} />
          <section aria-labelledby="pending-invites" className="space-y-3 border-t border-border-dark pt-5">
            <h2 id="pending-invites" className="font-heading text-section">Pending Invitations</h2>
            {!pending.length ? <EmptyState title="अभी कोई निमंत्रण लंबित नहीं है" /> : (
              <ul className="divide-y divide-border border-y border-border">
                {pending.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 break-words">
                      <strong className="break-all">{invitation.email}</strong>
                      <p>{roleLabel(catalog, invitation.roleKey)}, {scopeLabel(invitation)}</p>
                      <p>अंतिम समय {dateTime(invitation.expiresAt)}</p>
                    </div>
                    <Button variant="danger" aria-label={`${invitation.email} का निमंत्रण रद्द करें`} onClick={() => ask({
                      title: "निमंत्रण रद्द करें",
                      text: `${invitation.email} का लिंक बंद हो जाएगा।`,
                      label: "निमंत्रण रद्द करें",
                      run: async (reason) => {
                        await api.delete(`/api/users/invitations/${invitation.id}`, { reason });
                        await saved("निमंत्रण रद्द हो गया।");
                      },
                    })}>रद्द करें</Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <Dialog open={!!dialog} onOpenChange={(open) => { if (!open && !dialogBusy) closeDialog(); }}>
        {dialog && (
          <DialogContent title={dialog === "recovery" ? "Password Recovery" : dialog === "promote" ? "व्यवस्थापक बनाएँ" : link ? "निमंत्रण तैयार है" : "निमंत्रण बनाएँ"}
            closeDisabled={dialogBusy}
            onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus(); }}>
            {dialog === "promote" ? (
              <ChangeRole onBusyChange={setDialogBusy} onDone={() => { closeDialog(); void saved("मुख्य भूमिका बदल गई।"); }} />
            ) : link ? <OneTimeLink link={link} recovery={dialog === "recovery"} /> : catalog && (
              <AccessForm mode="invite" onBusyChange={setDialogBusy} catalog={catalog} onSubmit={async (email, input) => {
                const { data } = await api.post<{ data: { id: Id; token: string; expiresAt: string } }>("/api/users/invitations", { email, ...input });
                setLink({ url: `${window.location.origin}/invite#${encodeURIComponent(data.token)}`, expiresAt: data.expiresAt });
                await saved("निमंत्रण बन गया।");
              }} />
            )}
          </DialogContent>
        )}
      </Dialog>
      <ChangeDialog change={change} onClose={() => setChange(null)}
        restoreFocus={() => (changeOpener.current?.isConnected ? changeOpener.current : detailHeading.current ?? listHeading.current)?.focus()} />
    </>
  );
}

function OneTimeLink({ link, recovery }: { link: InviteLink; recovery: boolean }) {
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  return (
    <div className="space-y-3">
      <Notice tone="success">यह लिंक केवल इसी बार दिखेगा। लिंक खुद भेजें।</Notice>
      <Field label={recovery ? "पासवर्ड बदलने का लिंक" : "निमंत्रण लिंक"} help={`अंतिम समय ${dateTime(link.expiresAt)}`}>
        {(p) => <Input {...p} autoFocus readOnly value={link.url} onFocus={(event) => event.currentTarget.select()} />}
      </Field>
      <Button variant="secondary" onClick={async () => {
        try {
          await navigator.clipboard.writeText(link.url);
          setFailed(false);
          setMessage("लिंक कॉपी हो गया।");
        } catch {
          setFailed(true);
          setMessage("लिंक चुनकर कॉपी करें।");
        }
      }}>लिंक कॉपी करें</Button>
      {message && <Notice tone={failed ? "error" : "success"}>{message}</Notice>}
    </div>
  );
}
