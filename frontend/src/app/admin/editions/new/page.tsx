"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, uploadFile } from "@/lib/api";

function shiftDate(dateStr: string, days: number): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function NewEditionPage() {
  const router = useRouter();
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
      if (!pdfFile) {
        setMessage("Please select a PDF file.");
        setSubmitting(false);
        return;
      }

      const pdfUrl = await uploadFile("pdf", pdfFile);
      const coverImage = coverFile ? await uploadFile("image", coverFile) : undefined;

      await api.post("/api/editions", {
        title,
        slug,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        description,
        pdfUrl,
        coverImage,
      });

      setMessage("Edition created successfully!");
      router.push("/admin/editions");
    } catch (err: any) {
      setMessage(err.message || "An error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <nav className="text-sm text-muted mb-4">
        <Link href="/admin" className="hover:text-newspaper-red">
          Admin
        </Link>
        <span className="mx-2">›</span>
        <Link href="/admin/editions" className="hover:text-newspaper-red">
          Editions
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">New Edition</span>
      </nav>

      <h1 className="font-heading text-2xl font-bold text-charcoal mb-6">
        Create New Edition
      </h1>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Title */}
        <div>
          <label htmlFor="edition-title" className="block text-sm font-semibold text-charcoal mb-1">
            Edition Title *
          </label>
          <input
            id="edition-title"
            type="text"
            required
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="e.g. 13 May – 12 June 2026"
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
          <p className="text-xs text-muted mt-1">URL: /digital-paper/{slug || "..."}</p>
        </div>

        {/* Date range */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="start-date" className="block text-sm font-semibold text-charcoal mb-1">
              Start Date *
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
              End Date *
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

        {/* Article date-lag hint (informational only, not a filter/validation) */}
        {startDate && endDate && (
          <p className="text-xs text-muted -mt-2">
            Articles for this edition are typically dated between{" "}
            <span className="font-semibold text-charcoal">
              {shiftDate(startDate, -30)}
            </span>{" "}
            and{" "}
            <span className="font-semibold text-charcoal">
              {shiftDate(endDate, -30)}
            </span>{" "}
            — most of your linked articles will likely fall in this window
            (typical ~30-day editorial/print lag).
          </p>
        )}

        {/* Description */}
        <div>
          <label htmlFor="edition-description" className="block text-sm font-semibold text-charcoal mb-1">
            Description
          </label>
          <textarea
            id="edition-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Highlights of this edition..."
            className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red resize-vertical"
          />
        </div>

        {/* PDF Upload */}
        <div>
          <label htmlFor="edition-pdf" className="block text-sm font-semibold text-charcoal mb-1">
            Upload PDF *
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
            Upload Cover Image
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
            {submitting ? "Saving..." : "Create Edition"}
          </button>
          <Link
            href="/admin/editions"
            className="px-6 py-2.5 text-sm font-medium text-muted border border-border hover:bg-cream-dark transition-colors"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
