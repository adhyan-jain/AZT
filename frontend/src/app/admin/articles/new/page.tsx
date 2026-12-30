"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Notice, PageHeader } from "@/components/admin/page-parts";
import TagPicker, { type TaxonomyOption } from "@/components/TagPicker";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus, uploadFile } from "@/lib/api";
import { slugFrom } from "@/lib/slug";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";

interface EditionOption {
  id: number;
  title: string;
}

const NO_EDITION = "none";

const empty = {
  title: "",
  slug: "",
  excerpt: "",
  content: "",
  editionId: NO_EDITION,
  pdfPageNumber: "",
  standalone: false,
  isHighlighted: false,
};

type Errors = Partial<Record<"title" | "slug" | "excerpt" | "content" | "pdfPageNumber", string>>;

export default function NewArticlePage() {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState(empty);
  // Used in the address when the title has no Latin letters.
  const [fallbackSlug] = useState(() => `khabar-${Date.now().toString(36)}`);
  const [slugEdited, setSlugEdited] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [regionIds, setRegionIds] = useState<string[]>([]);
  const [communityIds, setCommunityIds] = useState<string[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState<"publish" | "draft" | null>(null);
  const [saved, setSaved] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const [editions, setEditions] = useState<EditionOption[]>([]);
  const [regions, setRegions] = useState<TaxonomyOption[]>([]);
  const [communities, setCommunities] = useState<TaxonomyOption[]>([]);
  const [categories, setCategories] = useState<TaxonomyOption[]>([]);
  const [optionsFailed, setOptionsFailed] = useState(false);

  function loadOptions() {
    const get = <T,>(path: string, set: (data: T[]) => void) => api.get<{ data: T[] }>(path).then((r) => set(r.data));
    return Promise.all([
      get("/api/editions", setEditions),
      get("/api/regions", setRegions),
      get("/api/communities", setCommunities),
      get("/api/categories", setCategories),
    ]).then(
      () => setOptionsFailed(false),
      () => setOptionsFailed(true),
    );
  }

  useEffect(() => {
    void loadOptions();
  }, []);

  const dirty =
    !saved &&
    (!!(form.title || form.excerpt || form.content || imageFile) || regionIds.length + communityIds.length + categoryIds.length > 0);
  useUnsaved(dirty);

  const slug = slugEdited ? form.slug : slugFrom(form.title, fallbackSlug);
  const change = (patch: Partial<typeof empty>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))));
  };

  function validate(): Errors {
    const found: Errors = {};
    if (!form.title.trim()) found.title = "शीर्षक लिखिए।";
    if (!form.content.trim()) found.content = "खबर लिखिए।";
    if (!form.excerpt.trim()) found.excerpt = "दो-तीन पंक्तियों का सारांश लिखिए।";
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) found.slug = "पते में केवल छोटे अंग्रेज़ी अक्षर, अंक और - चलेंगे।";
    if (form.pdfPageNumber && !/^[1-9]\d*$/.test(form.pdfPageNumber)) found.pdfPageNumber = "पृष्ठ संख्या 1 या उससे बड़ी होनी चाहिए।";
    return found;
  }

  async function save(isPublished: boolean) {
    if (saving) return;
    const found = validate();
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length) {
      if (found.excerpt || found.slug || found.pdfPageNumber) setMoreOpen(true);
      focusFirstInvalid();
      return;
    }
    setSaving(isPublished ? "publish" : "draft");
    try {
      const featuredImage = imageFile ? await uploadFile("image", imageFile) : undefined;
      const edition = form.standalone || form.editionId === NO_EDITION ? undefined : form.editionId;
      await api.post("/api/articles", {
        title: form.title.trim(),
        slug,
        excerpt: form.excerpt.trim(),
        content: form.content,
        featuredImage,
        editionId: edition,
        pdfPageNumber: form.standalone ? undefined : form.pdfPageNumber || undefined,
        standalone: form.standalone,
        isPublished,
        isHighlighted: form.isHighlighted,
        regionIds,
        communityIds,
        categoryIds,
      });
      setSaved(true);
      toast({ message: isPublished ? "खबर प्रकाशित हुई" : "मसौदा सहेजा गया" });
      router.push("/admin/articles");
    } catch (err) {
      if (errorStatus(err) === 409) {
        setErrors({ slug: "यह पता पहले से किसी खबर का है। इसे बदलिए।" });
        setMoreOpen(true);
        focusFirstInvalid();
      } else {
        setFailure(errorMessage(err, "खबर सहेजी नहीं जा सकी। फिर कोशिश करें।"));
      }
      setSaving(null);
    }
  }

  const tag = [...communities.filter((c) => communityIds.includes(String(c.id))), ...regions.filter((r) => regionIds.includes(String(r.id)))][0];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save(true);
      }}
    >
      <PageHeader title="नई खबर" />

      {optionsFailed && (
        <div className="mb-4">
          <Notice tone="warning" action={<Button variant="secondary" onClick={loadOptions}>फिर कोशिश करें</Button>}>
            अंक और विषयों की सूची पूरी लोड नहीं हुई।
          </Notice>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Field label="शीर्षक" error={errors.title} help={form.title ? `${[...form.title].length} अक्षर` : undefined}>
            {(p) => (
              <Textarea {...p} rows={2} value={form.title} onChange={(e) => change({ title: e.target.value.replace(/\n/g, " ") })} className="font-heading text-headline-story" />
            )}
          </Field>

          <Field label="खबर" error={errors.content} help="नया अनुच्छेद शुरू करने के लिए बीच में एक पंक्ति खाली छोड़ें।">
            {(p) => <Textarea {...p} rows={12} value={form.content} onChange={(e) => change({ content: e.target.value })} className="leading-[1.9]" />}
          </Field>

          <Field label="तस्वीर (ज़रूरी नहीं)">
            {(p) => <Input {...p} type="file" accept="image/*" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} />}
          </Field>

          <TagPicker label="समाज" options={communities} selectedIds={communityIds} onSelectedChange={setCommunityIds} onOptionsChange={setCommunities} endpoint="/api/communities" />
          <TagPicker label="इलाका" options={regions} selectedIds={regionIds} onSelectedChange={setRegionIds} onOptionsChange={setRegions} endpoint="/api/regions" />
          <TagPicker label="विषय" options={categories} selectedIds={categoryIds} onSelectedChange={setCategoryIds} onOptionsChange={setCategories} endpoint="/api/categories" />

          <details open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)} className="border border-border bg-paper px-4">
            <summary className="min-h-12 cursor-pointer py-3 font-bold">और जानकारी: सारांश, अंक, पृष्ठ और पता</summary>
            <div className="flex flex-col gap-4 pb-4">
              <Field label="सारांश" error={errors.excerpt}>
                {(p) => <Textarea {...p} rows={3} value={form.excerpt} onChange={(e) => change({ excerpt: e.target.value })} />}
              </Field>
              <Checkbox label="यह खबर किसी छपे अंक की नहीं है" checked={form.standalone} onCheckedChange={(v) => change({ standalone: v === true })} />
              {!form.standalone && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="अंक">
                    {(p) => (
                      <Select
                        {...p}
                        value={form.editionId}
                        onValueChange={(editionId) => change({ editionId })}
                        options={[{ value: NO_EDITION, label: "अभी तय नहीं" }, ...editions.map((ed) => ({ value: String(ed.id), label: ed.title }))]}
                      />
                    )}
                  </Field>
                  <Field label="छपा पृष्ठ" error={errors.pdfPageNumber}>
                    {(p) => <Input {...p} inputMode="numeric" value={form.pdfPageNumber} onChange={(e) => change({ pdfPageNumber: e.target.value })} />}
                  </Field>
                </div>
              )}
              <Field label="खबर का पता (अंग्रेज़ी में)" error={errors.slug} help={`/articles/${slug}`}>
                {(p) => (
                  <Input
                    {...p}
                    value={slug}
                    spellCheck={false}
                    onChange={(e) => {
                      setSlugEdited(true);
                      change({ slug: e.target.value });
                    }}
                  />
                )}
              </Field>
              <Checkbox label="मुखपृष्ठ पर सबसे ऊपर दिखाएँ" checked={form.isHighlighted} onCheckedChange={(v) => change({ isHighlighted: v === true })} />
            </div>
          </details>
        </div>

        <aside aria-label="झलक" className="min-w-0">
          <p className="mb-1.5 font-bold">मोबाइल पर ऐसी दिखेगी</p>
          <div className="break-words border border-border-dark p-4">
            {tag && <p className="text-meta font-bold text-newspaper-red">{tag.name}</p>}
            <p className="font-heading text-headline-story">{form.title || "शीर्षक यहाँ दिखेगा"}</p>
            <p className="mt-2 line-clamp-12 whitespace-pre-line leading-[1.9]">{form.content.replace(/<[^>]*>/g, "")}</p>
          </div>
        </aside>
      </div>

      <div className="mt-8 border-t-2 border-charcoal pt-4">
        {failure && (
          <div className="mb-4">
            <Notice tone="error">{failure}</Notice>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" busy={saving === "publish"} disabled={saving === "draft"}>
            अभी प्रकाशित करें
          </Button>
          <Button variant="secondary" busy={saving === "draft"} disabled={saving === "publish"} onClick={() => save(false)}>
            मसौदा सहेजें
          </Button>
          <Button asChild variant="text" className="sm:ml-auto">
            <Link href="/admin/articles">रद्द करें</Link>
          </Button>
        </div>
      </div>
    </form>
  );
}
