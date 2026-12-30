"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, uploadFile, errorMessage } from "@/lib/api";
import TagPicker, { TaxonomyOption } from "@/components/TagPicker";

interface EditionOption {
  id: number;
  title: string;
}

export default function NewArticlePage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [editionId, setEditionId] = useState("");
  const [pdfPageNumber, setPdfPageNumber] = useState("");
  const [standalone, setStandalone] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedCommunities, setSelectedCommunities] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [isPublished, setIsPublished] = useState(false);
  const [isHighlighted, setIsHighlighted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  const [editions, setEditions] = useState<EditionOption[]>([]);
  const [regions, setRegions] = useState<TaxonomyOption[]>([]);
  const [communities, setCommunities] = useState<TaxonomyOption[]>([]);
  const [categories, setCategories] = useState<TaxonomyOption[]>([]);
  const [optionErrors, setOptionErrors] = useState<string[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  async function loadOptions() {
    const results = await Promise.allSettled([
      api.get<{ data: EditionOption[] }>("/api/editions"),
      api.get<{ data: TaxonomyOption[] }>("/api/regions"),
      api.get<{ data: TaxonomyOption[] }>("/api/communities"),
      api.get<{ data: TaxonomyOption[] }>("/api/categories"),
    ]);

    const [editionsRes, regionsRes, communitiesRes, categoriesRes] = results;
    const errors: string[] = [];
    const labels = ["editions", "regions", "communities", "categories"];

    if (editionsRes.status === "fulfilled") setEditions(editionsRes.value.data);
    else errors.push(labels[0]);

    if (regionsRes.status === "fulfilled") setRegions(regionsRes.value.data);
    else errors.push(labels[1]);

    if (communitiesRes.status === "fulfilled") setCommunities(communitiesRes.value.data);
    else errors.push(labels[2]);

    if (categoriesRes.status === "fulfilled") setCategories(categoriesRes.value.data);
    else errors.push(labels[3]);

    setOptionErrors(errors);
    setLoadingOptions(false);
  }

  useEffect(() => {
    void Promise.resolve().then(loadOptions);
  }, []);

  function handleTitleChange(value: string) {
    setTitle(value);
    const generated = value.toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").trim();
    setSlug(generated);
  }

  function handleStandaloneChange(checked: boolean) {
    setStandalone(checked);
    if (checked) {
      setEditionId("");
      setPdfPageNumber("");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage("");
    try {
      const featuredImage = imageFile ? await uploadFile("image", imageFile) : undefined;

      await api.post("/api/articles", {
        title,
        slug,
        excerpt,
        content,
        featuredImage,
        editionId: standalone ? undefined : (editionId || undefined),
        pdfPageNumber: standalone ? undefined : (pdfPageNumber || undefined),
        standalone,
        isPublished,
        isHighlighted,
        regionIds: selectedRegions,
        communityIds: selectedCommunities,
        categoryIds: selectedCategories,
      });

      setMessage("Article created successfully!");
      router.push("/admin/articles");
    } catch (err) {
      setMessage(errorMessage(err, "An error occurred."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <nav className="text-sm text-muted mb-4">
        <Link href="/admin" className="hover:text-newspaper-red">Admin</Link>
        <span className="mx-2">›</span>
        <Link href="/admin/articles" className="hover:text-newspaper-red">Articles</Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">New Article</span>
      </nav>

      <h1 className="font-heading text-2xl font-bold text-charcoal mb-6">Write New Article</h1>

      {optionErrors.length > 0 && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm mb-4 flex items-center justify-between gap-3">
          <span>
            Couldn&apos;t load {optionErrors.join(", ")} — the list below may be
            incomplete. This is usually a slow/asleep database waking up; try again.
          </span>
          <button
            type="button"
            onClick={loadOptions}
            className="shrink-0 px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Title */}
        <div>
          <label htmlFor="article-title" className="block text-sm font-semibold text-charcoal mb-1">Title *</label>
          <input id="article-title" type="text" required value={title} onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="Article title" className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red" />
        </div>

        {/* Slug */}
        <div>
          <label htmlFor="article-slug" className="block text-sm font-semibold text-charcoal mb-1">Slug</label>
          <input id="article-slug" type="text" value={slug} onChange={(e) => setSlug(e.target.value)}
            className="w-full border border-border px-3 py-2 text-sm bg-cream-dark font-mono focus:outline-none focus:border-newspaper-red" />
          <p className="text-xs text-muted mt-1">URL: /articles/{slug || "..."}</p>
        </div>

        {/* Excerpt */}
        <div>
          <label htmlFor="article-excerpt" className="block text-sm font-semibold text-charcoal mb-1">Summary *</label>
          <textarea id="article-excerpt" rows={2} required value={excerpt} onChange={(e) => setExcerpt(e.target.value)}
            placeholder="Brief summary of the article..." className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red resize-vertical" />
        </div>

        {/* Content */}
        <div>
          <label htmlFor="article-content" className="block text-sm font-semibold text-charcoal mb-1">
            Content * <span className="text-xs text-muted font-normal">(HTML supported)</span>
          </label>
          <textarea id="article-content" rows={10} required value={content} onChange={(e) => setContent(e.target.value)}
            placeholder="<p>Write the full article content here...</p>" className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red resize-vertical font-mono" />
        </div>

        {/* Featured Image */}
        <div>
          <label htmlFor="article-image" className="block text-sm font-semibold text-charcoal mb-1">Featured Image</label>
          <input id="article-image" type="file" accept="image/*"
            onChange={(e) => setImageFile(e.target.files?.[0] || null)}
            className="w-full border border-border px-3 py-2 text-sm bg-white file:mr-3 file:py-1 file:px-3 file:border-0 file:bg-charcoal file:text-white file:text-xs file:font-semibold file:cursor-pointer" />
        </div>

        {/* Standalone toggle */}
        <div className="flex items-start gap-3 bg-cream-dark border border-border px-4 py-3">
          <input
            id="article-standalone"
            type="checkbox"
            checked={standalone}
            onChange={(e) => handleStandaloneChange(e.target.checked)}
            className="mt-0.5"
          />
          <label htmlFor="article-standalone" className="text-sm text-charcoal">
            <span className="font-semibold">This article doesn&apos;t belong to any Digital Paper edition.</span>
            <br />
            <span className="text-xs text-muted">
              Use this for web-only stories that will never be added to a PDF
              edition. Leave unchecked if the edition just hasn&apos;t been
              published yet — you can tag it later from the article list.
            </span>
          </label>
        </div>

        {/* Edition + PDF Page */}
        {!standalone && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="article-edition" className="block text-sm font-semibold text-charcoal mb-1">
                Edition <span className="text-xs text-muted font-normal">(optional — tag later if not yet published)</span>
              </label>
              <select id="article-edition" value={editionId} onChange={(e) => setEditionId(e.target.value)}
                disabled={loadingOptions}
                className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red disabled:opacity-50">
                <option value="">No edition yet...</option>
                {editions.map((ed) => (
                  <option key={ed.id} value={ed.id}>{ed.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="article-page" className="block text-sm font-semibold text-charcoal mb-1">PDF Page Number</label>
              <input id="article-page" type="number" min={1} value={pdfPageNumber} onChange={(e) => setPdfPageNumber(e.target.value)}
                placeholder="e.g. 5" className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red" />
            </div>
          </div>
        )}

        {/* Regions */}
        <TagPicker
          label="Region"
          options={regions}
          selectedIds={selectedRegions}
          onSelectedChange={setSelectedRegions}
          onOptionsChange={setRegions}
          endpoint="/api/regions"
          chipClassName="bg-newspaper-red text-white border-newspaper-red"
        />

        {/* Communities */}
        <TagPicker
          label="Community"
          options={communities}
          selectedIds={selectedCommunities}
          onSelectedChange={setSelectedCommunities}
          onOptionsChange={setCommunities}
          endpoint="/api/communities"
          chipClassName="bg-gold text-white border-gold"
        />

        {/* Categories */}
        <TagPicker
          label="Categories"
          options={categories}
          selectedIds={selectedCategories}
          onSelectedChange={setSelectedCategories}
          onOptionsChange={setCategories}
          endpoint="/api/categories"
          chipClassName="bg-charcoal text-white border-charcoal"
        />

        {/* Publish toggle */}
        <div className="flex items-center gap-3">
          <label htmlFor="article-publish" className="text-sm font-semibold text-charcoal">Publish</label>
          <button id="article-publish" type="button" onClick={() => setIsPublished(!isPublished)}
            className={`w-12 h-6 rounded-full relative transition-colors ${isPublished ? "bg-newspaper-red" : "bg-border"}`}>
            <span className={`block w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform ${isPublished ? "translate-x-6" : "translate-x-0.5"}`} />
          </button>
          <span className="text-xs text-muted">{isPublished ? "Yes" : "No"}</span>
        </div>

        {/* Highlight toggle */}
        <div className="flex items-center gap-3">
          <label htmlFor="article-highlight" className="text-sm font-semibold text-charcoal">Highlight this article</label>
          <button id="article-highlight" type="button" onClick={() => setIsHighlighted(!isHighlighted)}
            className={`w-12 h-6 rounded-full relative transition-colors ${isHighlighted ? "bg-newspaper-red" : "bg-border"}`}>
            <span className={`block w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform ${isHighlighted ? "translate-x-6" : "translate-x-0.5"}`} />
          </button>
          <span className="text-xs text-muted">{isHighlighted ? "Yes" : "No"}</span>
        </div>

        {/* Message */}
        {message && <div className="bg-cream-dark border border-border px-4 py-3 text-sm">{message}</div>}

        {/* Submit */}
        <div className="flex gap-3">
          <button type="submit" disabled={submitting}
            className="bg-newspaper-red text-white px-6 py-2.5 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors disabled:opacity-50">
            {submitting ? "Saving..." : "Create Article"}
          </button>
          <Link href="/admin/articles" className="px-6 py-2.5 text-sm font-medium text-muted border border-border hover:bg-cream-dark transition-colors">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
