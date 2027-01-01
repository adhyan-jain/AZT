"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus } from "@/lib/api";

type TextView = { textContent: string | null; publicText: string | null; printLabel: string | null; version: number };

export default function PageText({ path, page, close, onSave }: { path: string; page: number; close: () => void; onSave: () => Promise<void> }) {
  const toast = useToast();
  const [data, setData] = useState<TextView>();
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [loadingError, setLoadingError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState("");
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get<{ data: TextView }>(path);
      setData(data);
      setText(data.publicText ?? "");
      setLabel(data.printLabel ?? "");
      setLoadingError("");
    } catch (err) {
      setForbidden([403, 404].includes(errorStatus(err) ?? 0));
      setLoadingError(errorMessage(err, "यह पन्ना नहीं खुला।"));
    }
  }, [path]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save(action: "clear" | "label" | "remove") {
    if (!data || busy) return;
    if (action === "clear" && !text.trim()) { setEmpty(true); return; }
    setBusy(true);
    setError("");
    try {
      const publicText = action === "remove" ? null : action === "label" ? data.publicText : text.trim();
      await api.put(path, { expectedVersion: data.version, publicText, printLabel: label.trim() || null });
      toast({ message: action === "remove" ? "पन्ने का पाठ हटा दिया।" : "बदलाव सहेज दिया।" });
      await onSave();
      close();
    } catch (err) {
      setError(errorMessage(err, "पाठ सहेजा नहीं गया।"));
    } finally { setBusy(false); }
  }

  return <section className="grid gap-3 rounded-control border border-border bg-paper p-4">
    <h3 className="font-heading text-headline-list">Page {page} text</h3>
    <Button className="justify-self-start" variant="secondary" onClick={close}>Close</Button>
    {forbidden ? <NoAccess /> : loadingError ? <ErrorState message={loadingError} onRetry={load} /> : !data ? <LoadingState rows={2} /> :
      <form className="grid gap-3" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void save("clear"); }}>
        {error && <Notice tone="error">{error}</Notice>}
        {data.textContent && <details><summary className="flex min-h-11 cursor-pointer items-center">Original extracted text</summary>
          <p className="max-h-60 overflow-auto whitespace-pre-wrap">{data.textContent}</p>
          <Button variant="secondary" onClick={() => setText(data.textContent ?? "")}>Use text for review</Button>
        </details>}
        <Field label="Printed page number">{(p) => <Input {...p} value={label} onChange={(event) => setLabel(event.target.value)} maxLength={32} />}</Field>
        <Field label="Text shown on website" help="इस पाठ को पढ़ा और खोजा जा सकेगा। निजी जानकारी हटा दें।" error={empty && !text.trim() ? "पाठ लिखें।" : undefined}>
          {(p) => <Textarea {...p} value={text} onChange={(event) => setText(event.target.value)} rows={10} maxLength={200000} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy}>Save reviewed text</Button>
          <Button variant="secondary" disabled={busy || label.trim() === (data.printLabel ?? "")} onClick={() => void save("label")}>Save printed page number</Button>
          {data.publicText && <Button variant="danger" disabled={busy} onClick={() => void save("remove")}>Remove text</Button>}
        </div>
      </form>}
  </section>;
}
