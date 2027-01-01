"use client";

import { Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { DataTable, ErrorState, Notice, PageHeader, type Column } from "@/components/admin/page-parts";
import UploadSteps, { type UploadState } from "@/components/admin/upload-steps";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, getPdfUrl, uploadFile } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";

interface Release {
  id: number;
  title: string;
  description: string | null;
  releaseDate: string | null;
  pdfUrl: string;
}

const empty = { title: "", description: "", releaseDate: "" };

function ReleaseForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState(empty);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<{ title?: string; pdf?: string }>({});
  const [failure, setFailure] = useState("");
  const [upload, setUpload] = useState<UploadState | null>(null);
  const toast = useToast();
  const dirty = !!(form.title || form.description || form.releaseDate || pdfFile);
  useUnsaved(dirty);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (upload) return;
    const found = {
      title: form.title.trim() ? undefined : "नाम लिखिए।",
      pdf: pdfFile ? undefined : "PDF चुनिए।",
    };
    setErrors(found);
    setFailure("");
    if (!pdfFile || found.title) return void focusFirstInvalid();
    try {
      setUpload({ step: 0, percent: 0 });
      const pdfUrl = await uploadFile("pdf", pdfFile, { folder: "directory", onProgress: (percent) => setUpload({ step: 0, percent }) });
      setUpload({ step: 1, percent: 0 });
      await api.post("/api/directory", {
        title: form.title.trim(),
        description: form.description || undefined,
        releaseDate: form.releaseDate || undefined,
        pdfUrl,
      });
      toast({ message: "Directory publish हो गई है।" });
      onDone();
    } catch (err) {
      setUpload(null);
      setFailure(errorMessage(err, "निर्देशिका जोड़ी नहीं जा सकी।"));
    }
  }

  return (
    <form noValidate onSubmit={submit} className="mb-6 flex max-w-2xl flex-col gap-4 border border-border bg-paper p-5">
      <h2 className="font-heading text-headline-list">Add directory</h2>
      {failure && <Notice tone="error">{failure}</Notice>}
      <Field label="Name" error={errors.title}>
        {(p) => <Input {...p} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}
      </Field>
      <Field label="Description (optional)">
        {(p) => <Textarea {...p} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
      </Field>
      <Field label="Release date (optional)">
        {(p) => <Input {...p} type="date" value={form.releaseDate} onChange={(e) => setForm({ ...form, releaseDate: e.target.value })} />}
      </Field>
      <Field label="PDF" error={errors.pdf}>
        {(p) => <Input {...p} type="file" accept="application/pdf" onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)} />}
      </Field>
      {upload && <UploadSteps steps={["Upload PDF", "Save directory"]} state={upload} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={!!upload}>
          Publish
        </Button>
        {!upload && (
          <Button variant="secondary" onClick={() => (!dirty || window.confirm("भरी हुई जानकारी मिट जाएगी। क्या आप Cancel करना चाहते हैं?")) && onCancel()}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export default function AdminDirectoryPage() {
  const [releases, setReleases] = useState<Release[]>([]);
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [doomed, setDoomed] = useState<Release | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(
    () =>
      api.get<{ data: Release[] }>("/api/directory").then(
        (res) => {
          setReleases(res.data);
          setError("");
          setState("ready");
        },
        (err) => {
          setError(errorMessage(err, "निर्देशिका लोड नहीं हो सकी।"));
          setState("ready");
        },
      ),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function remove() {
    if (!doomed) return;
    setBusy(true);
    try {
      await api.delete(`/api/directory/${doomed.id}`);
      setReleases((all) => all.filter((r) => r.id !== doomed.id));
      toast({ message: "Directory delete हो गई है।" });
    } catch (err) {
      toast({ message: errorMessage(err, "मिटाया नहीं जा सका।") });
    } finally {
      setBusy(false);
      setDoomed(null);
    }
  }

  const columns: Column<Release>[] = [
    {
      label: "Name",
      plain: true,
      cell: (r) => (
        <>
          <span className="font-heading text-headline-list">{r.title}</span>
          {r.description && <span className="block text-meta text-muted">{r.description}</span>}
        </>
      ),
    },
    { label: "Date", cell: (r) => (r.releaseDate ? formatDate(r.releaseDate) : "Not set") },
    {
      label: "Action",
      plain: true,
      cell: (r) => (
        <div className="flex flex-wrap gap-2">
          <a href={getPdfUrl(r.pdfUrl)} target="_blank" rel="noreferrer" className={buttonClass("secondary")} aria-label={`View PDF for ${r.title}`}>
            View PDF
          </a>
          <Button variant="text" onClick={() => setDoomed(r)} aria-label={`Delete ${r.title}`}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Printed directories">
        {!adding && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-5" /> Add directory
          </Button>
        )}
      </PageHeader>
      {adding && (
        <ReleaseForm
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            void load();
          }}
        />
      )}
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <DataTable
          caption="Published directories"
          columns={columns}
          rows={releases}
          rowKey={(r) => r.id}
          state={state}
          empty={{ title: "No directories yet" }}
        />
      )}
      <ConfirmDialog
        open={!!doomed}
        title="Delete directory"
        text={`"${doomed?.title}" वेबसाइट से हट जाएगी। इसे वापस नहीं लाया जा सकता।`}
        confirmLabel="Delete directory"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDoomed(null)}
      />
    </>
  );
}
