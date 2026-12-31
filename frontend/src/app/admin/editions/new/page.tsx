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
import { INTAKE_ACCEPT, intakeError, intakeKind, type IntakeMetadata } from "@/lib/upload";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";

type Errors = Partial<Record<"start" | "last" | "pdf" | "pages", string>>;

export default function NewEditionPage() {
  const router = useRouter();
  const [form, setForm] = useState(() => ({ start: defaultStart(), last: "", title: "", year: "", issueNo: "", price: "", pages: "" }));
  const [special, setSpecial] = useState(false);
  const [overlap, setOverlap] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [metadata, setMetadata] = useState<IntakeMetadata>({});
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  useUnsaved(!busy && !!files.length);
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
      pdf: intakeError(files) || undefined,
      pages: form.pages && (Number(form.pages) < 1 || Number(form.pages) > 200) ? "1 से 200 तक पन्ने भरें।" : undefined,
    };
    setErrors(found);
    setFailure("");
    if (Object.values(found).some(Boolean)) return void focusFirstInvalid();
    setBusy(true);
    try {
      const { data } = await api.post<{ data: { id: number | string } }>("/api/editions", {
        title: form.title.trim() || range,
        ...issueWindow(form.start, last),
        year: form.year ? Number(form.year) : undefined,
        issueNo: form.issueNo ? Number(form.issueNo) : undefined,
        price: form.price ? Number(form.price) : undefined,
        expectedPages: form.pages ? Number(form.pages) : undefined,
        special: special || undefined,
      });
      handOver(files, metadata);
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
      <PageHeader title="Upload Issue" />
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
        <Field label="अंक में कुल पन्ने" error={errors.pages}>
          {(p) => <Input {...p} inputMode="numeric" value={form.pages}
            onChange={(e) => change({ pages: e.target.value.replace(/\D/g, "") })} />}
        </Field>
        {(overlap || special) && <Checkbox label="यह विशेष अंक है" checked={special} onCheckedChange={(v) => setSpecial(v === true)} />}
        <Field label="अख़बार की फ़ाइलें" error={errors.pdf} help="PDF या ZIP 500 MB तक। Quark 1.5 GB तक। Quark और PDF साथ चुन सकते हैं।">
          {(p) => (
            <Input
              {...p}
              type="file"
              accept={INTAKE_ACCEPT}
              multiple
              onChange={(e) => {
                setFiles(Array.from(e.target.files ?? []));
                setErrors({});
              }}
            />
          )}
        </Field>
        {files.some((file) => intakeKind(file.name) === "QUARK") && (
          <div className="grid gap-3 sm:grid-cols-3">
            {([["quarkVersion", "Quark संस्करण"], ["operatingSystem", "ऑपरेटिंग सिस्टम"], ["layout", "लेआउट का नाम"]] as const)
              .map(([key, label]) => <Field key={key} label={label}>
                {(p) => <Input {...p} maxLength={key === "layout" ? 120 : 80} value={metadata[key] ?? ""}
                  onChange={(e) => setMetadata({ ...metadata, [key]: e.target.value })} />}
              </Field>)}
          </div>
        )}
        <details className="border border-border p-3">
          <summary className="min-h-11 cursor-pointer focus-visible:outline">Quark से PDF और ZIP बनाने का तरीका</summary>
          <p>File &gt; Export &gt; Layout as PDF में सभी पन्ने चुनें। अलग-अलग पन्ने छपाई के क्रम में रखें। PDF पर पासवर्ड न लगाएँ।</p>
          <p>ऐसा यूनिकोड पाठ रखें जिसे चुना जा सके। अनुमति वाले फ़ॉन्ट PDF में शामिल करें। साफ़ तस्वीरें और एक जैसी अनुच्छेद शैलियाँ रखें। Articles पैलेट हो तो पढ़ने का क्रम भरें।</p>
          <p>ZIP में एक PDF, तस्वीरें और एक JSON या CSV सूची दें। मूल पाठ की TXT फ़ाइल भी साथ दे सकते हैं।</p>
          <a href="/sample-print-manifest.json" download className="inline-flex min-h-11 items-center underline">नमूना सूची डाउनलोड करें</a>
        </details>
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
