"use client";

import { useState } from "react";
import Link from "next/link";

export default function NewEditionPage() {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [description, setDescription] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  // Auto-generate slug from title
  function handleTitleChange(value: string) {
    setTitle(value);
    const generated = value
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .trim();
    setSlug(generated);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage("");

    try {
      // In MVP, we'll POST to the backend API
      // For now, just show a success message
      const formData = new FormData();
      formData.append("title", title);
      formData.append("slug", slug);
      formData.append("startDate", startDate);
      formData.append("endDate", endDate);
      formData.append("description", description);
      if (pdfFile) formData.append("pdf", pdfFile);
      if (coverFile) formData.append("coverImage", coverFile);

      // TODO: POST to /editions when backend is ready
      // const res = await fetch('http://localhost:5000/editions', {
      //   method: 'POST',
      //   body: formData,
      // });

      setMessage("संस्करण सफलतापूर्वक बनाया गया! (डेमो — बैकएंड कनेक्ट होने पर काम करेगा)");
    } catch {
      setMessage("त्रुटि हुई। कृपया पुनः प्रयास करें।");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <nav className="text-sm text-muted mb-4">
        <Link href="/admin" className="hover:text-newspaper-red">
          एडमिन
        </Link>
        <span className="mx-2">›</span>
        <Link href="/admin/editions" className="hover:text-newspaper-red">
          संस्करण
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">नया संस्करण</span>
      </nav>

      <h1 className="font-heading text-2xl font-bold text-charcoal mb-6">
        नया संस्करण बनाएं
      </h1>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Title */}
        <div>
          <label htmlFor="edition-title" className="block text-sm font-semibold text-charcoal mb-1">
            संस्करण शीर्षक *
          </label>
          <input
            id="edition-title"
            type="text"
            required
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="उदा: 13 मई – 12 जून 2026"
            className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
          />
        </div>

        {/* Slug */}
        <div>
          <label htmlFor="edition-slug" className="block text-sm font-semibold text-charcoal mb-1">
            Slug
          </label>
          <input
            id="edition-slug"
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="auto-generated"
            className="w-full border border-border px-3 py-2 text-sm bg-cream-dark font-mono focus:outline-none focus:border-newspaper-red"
          />
          <p className="text-xs text-muted mt-1">URL: /epaper/{slug || "..."}</p>
        </div>

        {/* Date range */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="start-date" className="block text-sm font-semibold text-charcoal mb-1">
              प्रारंभ तिथि *
            </label>
            <input
              id="start-date"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
            />
          </div>
          <div>
            <label htmlFor="end-date" className="block text-sm font-semibold text-charcoal mb-1">
              समाप्ति तिथि *
            </label>
            <input
              id="end-date"
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label htmlFor="edition-description" className="block text-sm font-semibold text-charcoal mb-1">
            विवरण
          </label>
          <textarea
            id="edition-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="इस संस्करण की विशेषताएं..."
            className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red resize-vertical"
          />
        </div>

        {/* PDF Upload */}
        <div>
          <label htmlFor="edition-pdf" className="block text-sm font-semibold text-charcoal mb-1">
            PDF अपलोड करें *
          </label>
          <input
            id="edition-pdf"
            type="file"
            accept=".pdf"
            required
            onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
            className="w-full border border-border px-3 py-2 text-sm bg-white file:mr-3 file:py-1 file:px-3 file:border-0 file:bg-newspaper-red file:text-white file:text-xs file:font-semibold file:cursor-pointer"
          />
        </div>

        {/* Cover Image Upload */}
        <div>
          <label htmlFor="edition-cover" className="block text-sm font-semibold text-charcoal mb-1">
            कवर इमेज अपलोड करें
          </label>
          <input
            id="edition-cover"
            type="file"
            accept="image/*"
            onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
            className="w-full border border-border px-3 py-2 text-sm bg-white file:mr-3 file:py-1 file:px-3 file:border-0 file:bg-charcoal file:text-white file:text-xs file:font-semibold file:cursor-pointer"
          />
        </div>

        {/* Message */}
        {message && (
          <div className="bg-cream-dark border border-border px-4 py-3 text-sm">
            {message}
          </div>
        )}

        {/* Submit */}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="bg-newspaper-red text-white px-6 py-2.5 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors disabled:opacity-50"
          >
            {submitting ? "सहेज रहा है..." : "संस्करण बनाएं"}
          </button>
          <Link
            href="/admin/editions"
            className="px-6 py-2.5 text-sm font-medium text-muted border border-border hover:bg-cream-dark transition-colors"
          >
            रद्द करें
          </Link>
        </div>
      </form>
    </div>
  );
}
