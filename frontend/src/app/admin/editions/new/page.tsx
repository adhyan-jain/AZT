"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { handOver } from "@/components/admin/file-upload";
import { Notice, PageHeader } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { defaultLastDay, defaultStart, issueRange, issueWindow } from "@/lib/issues";
import { MAX_PDF } from "@/lib/upload";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";

type Errors = Partial<Record<"start" | "last" | "pdf", string>>;

export default function NewEditionPage() {
  const router = useRouter();
  const [form, setForm] = useState(() => ({ start: defaultStart(), last: "", title: "", year: "", issueNo: "", price: "" }));
  const [special, setSpecial] = useState(false);
  const [overlap, setOverlap] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  useUnsaved(!busy && !!file);
  // Untouched fields follow the start date.
  const last = form.last || (form.start && defaultLastDay(form.start));
  const range = form.start && last ? issueRange({ title: "", ...issueWindow(form.start, last) }) : "";
  const change = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors({});
    setOverlap("");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found: Errors = {
      start: form.start ? undefined : "शुरू की तारीख चुनिए।",
      last: last && last >= form.start ? undefined : "आख़िरी तारीख शुरू की तारीख के बाद होनी चाहिए।",
      pdf: !file ? "अख़बार की PDF चुनिए।" : file.size > MAX_PDF ? "फ़ाइल 500 MB से बड़ी है।" : undefined,
    };
    setErrors(found);
    setFailure("");
    if (!file || Object.values(found).some(Boolean)) return void focusFirstInvalid();
    setBusy(true);
    try {
      const { data } = await api.post<{ data: { id: number | string } }>("/api/editions", {
        title: form.title.trim() || range,
        ...issueWindow(form.start, last),
        year: form.year ? Number(form.year) : undefined,
        issueNo: form.issueNo ? Number(form.issueNo) : undefined,
        price: form.price ? Number(form.price) : undefined,
        special: special || undefined,
      });
      handOver(file);
      router.push(`/admin/editions/${data.id}`);
    } catch (err) {
      setBusy(false);
      if (errorStatus(err) === 409) setOverlap(errorMessage(err, "इन तारीखों का अंक पहले से है।"));
      else setFailure(errorMessage(err, "अंक बनाया नहीं जा सका।"));
    }
  }

  const number = (key: "year" | "issueNo" | "price", label: string) => (
    <Field label={label}>
      {(p) => <Input {...p} inputMode="numeric" value={form[key]} onChange={(e) => change({ [key]: e.target.value.replace(/\D/g, "") })} />}
    </Field>
  );

  return (
    <form noValidate onSubmit={submit}>
      <PageHeader title="अंक अपलोड" />
      <div className="flex max-w-xl flex-col gap-4">
        {failure && <Notice tone="error">{failure}</Notice>}
        {overlap && (
          <Notice tone="warning">
            {overlap} अधूरा अपलोड आगे बढ़ाना हो तो <Link href="/admin/editions" className="underline">प्रकाशन</Link> में वही अंक खोलें। यह अलग विशेष अंक हो तो नीचे निशान लगाएँ।
          </Notice>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="शुरू" error={errors.start}>
            {(p) => <Input {...p} type="date" value={form.start} onChange={(e) => change({ start: e.target.value, last: "" })} />}
          </Field>
          <Field label="आख़िर" error={errors.last}>
            {(p) => <Input {...p} type="date" value={last} onChange={(e) => change({ last: e.target.value })} />}
          </Field>
        </div>
        <Field label="अंक का नाम" help="खाली छोड़ने पर तारीखें ही नाम होंगी।">
          {(p) => <Input {...p} value={form.title} placeholder={range} onChange={(e) => change({ title: e.target.value })} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          {number("year", "वर्ष")}
          {number("issueNo", "अंक संख्या")}
          {number("price", "मूल्य (₹)")}
        </div>
        {(overlap || special) && <Checkbox label="यह विशेष अंक है" checked={special} onCheckedChange={(v) => setSpecial(v === true)} />}
        <Field label="अख़बार की PDF" error={errors.pdf} help="500 MB तक। अगले पन्ने पर अपलोड की प्रगति दिखेगी।">
          {(p) => (
            <Input
              {...p}
              type="file"
              accept="application/pdf"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setErrors({});
              }}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" busy={busy}>
            अंक बनाएँ और अपलोड करें
          </Button>
          <Button asChild variant="secondary">
            <Link href="/admin/editions">रद्द करें</Link>
          </Button>
        </div>
      </div>
    </form>
  );
}
