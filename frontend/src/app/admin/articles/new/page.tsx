"use client";

import { useState } from "react";
import Link from "next/link";
import { mockEditions, mockRegions, mockCommunities } from "@/lib/mock-data";

export default function NewArticlePage() {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [editionId, setEditionId] = useState("");
  const [pdfPageNumber, setPdfPageNumber] = useState("");
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedCommunities, setSelectedCommunities] = useState<string[]>([]);
  const [isPublished, setIsPublished] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage("");
    try {
      // TODO: POST to /articles when backend is ready
      setMessage("समाचार सफलतापूर्वक बनाया गया! (डेमो)");
    } catch {
      setMessage("त्रुटि हुई।");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <nav className="text-sm text-muted mb-4">
        <Link href="/admin" className="hover:text-newspaper-red">एडमिन</Link>
        <span className="mx-2">›</span>
        <Link href="/admin/articles" className="hover:text-newspaper-red">समाचार</Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">नया समाचार</span>
      </nav>

      <h1 className="font-heading text-2xl font-bold text-charcoal mb-6">नया समाचार लिखें</h1>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Title */}
        <div>
          <label htmlFor="article-title" className="block text-sm font-semibold text-charcoal mb-1">शीर्षक *</label>
          <input id="article-title" type="text" required value={title} onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="समाचार का शीर्षक" className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red" />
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
          <label htmlFor="article-excerpt" className="block text-sm font-semibold text-charcoal mb-1">सारांश *</label>
          <textarea id="article-excerpt" rows={2} required value={excerpt} onChange={(e) => setExcerpt(e.target.value)}
            placeholder="समाचार का संक्षिप्त सारांश..." className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red resize-vertical" />
        </div>

        {/* Content */}
        <div>
          <label htmlFor="article-content" className="block text-sm font-semibold text-charcoal mb-1">
            विषय-वस्तु * <span className="text-xs text-muted font-normal">(HTML समर्थित)</span>
          </label>
          <textarea id="article-content" rows={10} required value={content} onChange={(e) => setContent(e.target.value)}
            placeholder="<p>समाचार की पूरी विषय-वस्तु यहाँ लिखें...</p>" className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red resize-vertical font-mono" />
        </div>

        {/* Featured Image */}
        <div>
          <label htmlFor="article-image" className="block text-sm font-semibold text-charcoal mb-1">मुख्य छवि</label>
          <input id="article-image" type="file" accept="image/*"
            className="w-full border border-border px-3 py-2 text-sm bg-white file:mr-3 file:py-1 file:px-3 file:border-0 file:bg-charcoal file:text-white file:text-xs file:font-semibold file:cursor-pointer" />
        </div>

        {/* Edition + PDF Page */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="article-edition" className="block text-sm font-semibold text-charcoal mb-1">संस्करण *</label>
            <select id="article-edition" required value={editionId} onChange={(e) => setEditionId(e.target.value)}
              className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red">
              <option value="">चुनें...</option>
              {mockEditions.map((ed) => (
                <option key={ed.id} value={ed.id}>{ed.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="article-page" className="block text-sm font-semibold text-charcoal mb-1">PDF पृष्ठ संख्या</label>
            <input id="article-page" type="number" min={1} value={pdfPageNumber} onChange={(e) => setPdfPageNumber(e.target.value)}
              placeholder="उदा: 5" className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red" />
          </div>
        </div>

        {/* Regions */}
        <div>
          <label className="block text-sm font-semibold text-charcoal mb-2">क्षेत्र</label>
          <div className="flex flex-wrap gap-2">
            {mockRegions.map((region) => (
              <button key={region.id} type="button" onClick={() => toggleRegion(region.id)}
                className={`px-3 py-1 text-xs font-medium border transition-colors ${
                  selectedRegions.includes(region.id)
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
          <label className="block text-sm font-semibold text-charcoal mb-2">समुदाय</label>
          <div className="flex flex-wrap gap-2">
            {mockCommunities.map((community) => (
              <button key={community.id} type="button" onClick={() => toggleCommunity(community.id)}
                className={`px-3 py-1 text-xs font-medium border transition-colors ${
                  selectedCommunities.includes(community.id)
                    ? "bg-gold text-white border-gold"
                    : "bg-white text-charcoal border-border hover:border-gold"
                }`}>
                {community.name}
              </button>
            ))}
          </div>
        </div>

        {/* Publish toggle */}
        <div className="flex items-center gap-3">
          <label htmlFor="article-publish" className="text-sm font-semibold text-charcoal">प्रकाशित करें</label>
          <button id="article-publish" type="button" onClick={() => setIsPublished(!isPublished)}
            className={`w-12 h-6 rounded-full relative transition-colors ${isPublished ? "bg-newspaper-red" : "bg-border"}`}>
            <span className={`block w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform ${isPublished ? "translate-x-6" : "translate-x-0.5"}`} />
          </button>
          <span className="text-xs text-muted">{isPublished ? "हाँ" : "नहीं"}</span>
        </div>

        {/* Message */}
        {message && <div className="bg-cream-dark border border-border px-4 py-3 text-sm">{message}</div>}

        {/* Submit */}
        <div className="flex gap-3">
          <button type="submit" disabled={submitting}
            className="bg-newspaper-red text-white px-6 py-2.5 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors disabled:opacity-50">
            {submitting ? "सहेज रहा है..." : "समाचार बनाएं"}
          </button>
          <Link href="/admin/articles" className="px-6 py-2.5 text-sm font-medium text-muted border border-border hover:bg-cream-dark transition-colors">
            रद्द करें
          </Link>
        </div>
      </form>
    </div>
  );
}
