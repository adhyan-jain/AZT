"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, uploadFile } from "@/lib/api";

interface Option {
  id: number;
  title?: string;
  name?: string;
}

export default function NewArticlePage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [editionId, setEditionId] = useState("");
  const [pdfPageNumber, setPdfPageNumber] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedCommunities, setSelectedCommunities] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [isPublished, setIsPublished] = useState(false);
  const [isHighlighted, setIsHighlighted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  const [editions, setEditions] = useState<Option[]>([]);
  const [regions, setRegions] = useState<Option[]>([]);
  const [communities, setCommunities] = useState<Option[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);

  useEffect(() => {
    async function loadOptions() {
      try {
        const [editionsRes, regionsRes, communitiesRes, categoriesRes] = await Promise.all([
          api.get<{ data: Option[] }>("/api/editions"),
          api.get<{ data: Option[] }>("/api/regions"),
          api.get<{ data: Option[] }>("/api/communities"),
          api.get<{ data: Option[] }>("/api/categories"),
        ]);
        setEditions(editionsRes.data);
        setRegions(regionsRes.data);
        setCommunities(communitiesRes.data);
        setCategories(categoriesRes.data);
      } catch {
        // options failed to load; form remains usable with empty lists
      }
    }
    loadOptions();
  }, []);

  function handleTitleChange(value: string) {
    setTitle(value);
    const generated = value.toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").trim();
    setSlug(generated);
  }

  function toggleRegion(id: string) {
    setSelectedRegions((prev) => prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]);
  }

  function toggleCommunity(id: string) {
    setSelectedCommunities((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]);
  }

  function toggleCategory(id: string) {
    setSelectedCategories((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]);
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
        editionId: editionId || undefined,
        pdfPageNumber: pdfPageNumber || undefined,
        isPublished,
        isHighlighted,
        regionIds: selectedRegions,
        communityIds: selectedCommunities,
        categoryIds: selectedCategories,
      });

      setMessage("Article created successfully!");
      router.push("/admin/articles");
    } catch (err: any) {
      setMessage(err.message || "An error occurred.");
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

        {/* Edition + PDF Page */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="article-edition" className="block text-sm font-semibold text-charcoal mb-1">Edition *</label>
            <select id="article-edition" required value={editionId} onChange={(e) => setEditionId(e.target.value)}
              className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red">
              <option value="">Select...</option>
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

        {/* Regions */}
        <div>
          <label className="block text-sm font-semibold text-charcoal mb-2">Region</label>
          <div className="flex flex-wrap gap-2">
            {regions.map((region) => (
              <button key={region.id} type="button" onClick={() => toggleRegion(String(region.id))}
                className={`px-3 py-1 text-xs font-medium border transition-colors ${
                  selectedRegions.includes(String(region.id))
                    ? "bg-newspaper-red text-white border-newspaper-red"
                    : "bg-white text-charcoal border-border hover:border-newspaper-red"
                }`}>
                {region.name}
              </button>
            ))}
          </div>
        </div>

        {/* Communities */}
        <div>
          <label className="block text-sm font-semibold text-charcoal mb-2">Community</label>
          <div className="flex flex-wrap gap-2">
            {communities.map((community) => (
              <button key={community.id} type="button" onClick={() => toggleCommunity(String(community.id))}
                className={`px-3 py-1 text-xs font-medium border transition-colors ${
                  selectedCommunities.includes(String(community.id))
                    ? "bg-gold text-white border-gold"
                    : "bg-white text-charcoal border-border hover:border-gold"
                }`}>
                {community.name}
              </button>
            ))}
          </div>
        </div>

        {/* Categories */}
        <div>
          <label className="block text-sm font-semibold text-charcoal mb-2">Categories</label>
          <div className="flex flex-wrap gap-2">
            {categories.map((category) => (
              <button key={category.id} type="button" onClick={() => toggleCategory(String(category.id))}
                className={`px-3 py-1 text-xs font-medium border transition-colors ${
                  selectedCategories.includes(String(category.id))
                    ? "bg-charcoal text-white border-charcoal"
                    : "bg-white text-charcoal border-border hover:border-charcoal"
                }`}>
                {category.name}
              </button>
            ))}
          </div>
        </div>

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
