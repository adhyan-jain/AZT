"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Notice, PageHeader } from "@/components/admin/page-parts";
import UploadSteps, { type UploadState } from "@/components/admin/upload-steps";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus, uploadFile } from "@/lib/api";
import { defaultLastDay, issueRange, issueWindow } from "@/lib/issues";
import { slugFrom } from "@/lib/slug";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";

const empty = { title: "", slug: "", start: "", last: "" };
type Errors = Partial<Record<keyof typeof empty | "pdf", string>>;

export default function NewEditionPage() {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState(empty);
  const [edited, setEdited] = useState({ title: false, slug: false, last: false });
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [cover, setCover] = useState<{ file: File; preview: string } | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [saved, setSaved] = useState(false);

  useUnsaved(!saved && !!(form.title || form.start || pdfFile || cover));
  useEffect(() => () => void (cover && URL.revokeObjectURL(cover.preview)), [cover]);

  // Untouched fields follow the start date.
  const last = edited.last ? form.last : form.start && defaultLastDay(form.start);
  const range = form.start && last ? issueRange({ title: "", ...issueWindow(form.start, last) }) : "";
  const title = edited.title ? form.title : range;
  const slug = edited.slug ? form.slug : form.start ? slugFrom(title, `ank-${form.start}`) : "";

  const change = (key: keyof typeof empty, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (key !== "start") setEdited((e) => ({ ...e, [key]: true }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (upload) return;
    const found: Errors = {};
    if (!pdfFile) found.pdf = "अख़बार की PDF चुनिए।";
    if (!form.start) found.start = "शुरू की तारीख चुनिए।";
    if (form.start && (!last || last < form.start)) found.last = "आख़िरी तारीख शुरू की तारीख के बाद होनी चाहिए।";
    if (!title.trim()) found.title = "अंक का नाम लिखिए।";
    if (slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) found.slug = "पते में केवल छोटे अंग्रेज़ी अक्षर, अंक और - चलेंगे।";
    setErrors(found);
    setFailure("");
    if (!pdfFile || Object.values(found).some(Boolean)) return void focusFirstInvalid();

    // Shared by both uploads so the PDF and its cover land in the same folder.
    const batchId = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const send = (step: number, kind: "pdf" | "image", file: File) => {
      setUpload({ step, percent: 0 });
      return uploadFile(kind, file, { folder: "epaper", batchId, onProgress: (percent) => setUpload({ step, percent }) });
    };

    try {
      const pdfUrl = await send(0, "pdf", pdfFile);
      const coverImage = cover ? await send(1, "image", cover.file) : undefined;
      setUpload({ step: cover ? 2 : 1, percent: 0 });
      await api.post("/api/editions", { title: title.trim(), slug, ...issueWindow(form.start, last), pdfUrl, coverImage });
      setSaved(true);
      toast({ message: "अंक जोड़ दिया गया" });
      router.push("/admin/editions");
    } catch (err) {
      setUpload(null);
      if (errorStatus(err) === 409) {
        setErrors({ slug: "यह पता पहले से किसी अंक का है। इसे बदलिए।" });
        focusFirstInvalid();
      } else {
        setFailure(errorMessage(err, "अंक अपलोड नहीं हो सका।"));
      }
    }
  }

  const steps = ["PDF अपलोड", ...(cover ? ["मुखपृष्ठ अपलोड"] : []), "अंक सहेजना"];

  return (
    <form noValidate onSubmit={submit}>
      <PageHeader title="अंक अपलोड" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {failure && <Notice tone="error">{failure} आपकी भरी जानकारी बनी हुई है, फिर कोशिश करें।</Notice>}
          <Field label="अख़बार की PDF" error={errors.pdf} help="बड़ी फ़ाइल में कुछ मिनट लग सकते हैं। पूरा होने तक यह पेज खुला रखें।">
            {(p) => (
              <Input
                {...p}
                type="file"
                accept="application/pdf"
                onChange={(e) => {
                  setPdfFile(e.target.files?.[0] ?? null);
                  setErrors((x) => ({ ...x, pdf: undefined }));
                }}
              />
            )}
          </Field>
          {upload && <UploadSteps steps={steps} state={upload} />}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={!!upload}>
              {failure ? "फिर अपलोड करें" : "अंक अपलोड करें"}
            </Button>
            {!upload && (
              <Button asChild variant="secondary">
                <Link href="/admin/editions">रद्द करें</Link>
              </Button>
            )}
          </div>
        </div>

        <section aria-label="अंक की जानकारी" className="flex min-w-0 flex-col gap-4 border border-border bg-paper p-5">
          <h2 className="font-heading text-headline-list">अंक की जानकारी</h2>
          <Field label="शुरू" error={errors.start}>
            {(p) => <Input {...p} type="date" value={form.start} onChange={(e) => change("start", e.target.value)} />}
          </Field>
          <Field label="आख़िर" error={errors.last} help="शुरू की तारीख चुनते ही आख़िर की तारीख अपने आप भरती है।">
            {(p) => <Input {...p} type="date" value={last} onChange={(e) => change("last", e.target.value)} />}
          </Field>
          <Field label="अंक का नाम" error={errors.title}>
            {(p) => <Input {...p} value={title} onChange={(e) => change("title", e.target.value)} />}
          </Field>
          <Field label="अंक का पता (अंग्रेज़ी में)" error={errors.slug} help={slug ? `/digital-paper/${slug}` : undefined}>
            {(p) => <Input {...p} value={slug} spellCheck={false} onChange={(e) => change("slug", e.target.value)} />}
          </Field>
          <Field label="मुखपृष्ठ की तस्वीर (ज़रूरी नहीं)">
            {(p) => (
              <Input
                {...p}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setCover(file ? { file, preview: URL.createObjectURL(file) } : null);
                }}
              />
            )}
          </Field>
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
            <img src={cover.preview} alt="चुना हुआ मुखपृष्ठ" className="w-36 border border-border-dark" />
          )}
        </section>
      </div>
    </form>
  );
}
