"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, uploadFile, errorMessage } from "@/lib/api";

interface DirectoryRelease {
  id: number;
  title: string;
  slug: string;
  description: string | null;
  releaseDate: string | null;
  pdfUrl: string;
  createdAt: string;
}

export default function AdminDirectoryPage() {
  const [releases, setReleases] = useState<DirectoryRelease[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [releaseDate, setReleaseDate] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState(0);
  const [formError, setFormError] = useState("");

  async function load() {
    try {
      const res = await api.get<{ data: DirectoryRelease[] }>("/api/directory");
      setReleases(res.data);
    } catch (err) {
      setError(errorMessage(err, "Could not load directory releases."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  function resetForm() {
    setTitle("");
    setDescription("");
    setReleaseDate("");
    setPdfFile(null);
    setFormError("");
    setStage("");
    setProgress(0);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pdfFile) {
      setFormError("Please select a PDF file.");
      return;
    }
    setSubmitting(true);
    setFormError("");
    try {
      const pdfSizeMb = (pdfFile.size / 1024 / 1024).toFixed(1);
      setStage(`Uploading PDF to server (${pdfSizeMb} MB)...`);
      const pdfUrl = await uploadFile("pdf", pdfFile, {
        folder: "directory",
        onProgress: (percent) => {
          setProgress(percent);
          if (percent >= 100) {
            setStage(`Saving to cloud storage (${pdfSizeMb} MB)...`);
          }
        },
      });

      setStage("Saving release...");
      await api.post("/api/directory", {
        title,
        description: description || undefined,
        releaseDate: releaseDate || undefined,
        pdfUrl,
      });

      resetForm();
      setShowForm(false);
      await load();
    } catch (err) {
      setFormError(errorMessage(err, "Could not create release."));
    } finally {
      setSubmitting(false);
      setStage("");
    }
  }

  async function handleDelete(id: number) {
    if (!confirm("Delete this directory release? This can't be undone.")) return;
    try {
      await api.delete(`/api/directory/${id}`);
      setReleases((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      alert(errorMessage(err, "Error deleting release."));
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <nav className="text-sm text-muted mb-4">
        <Link href="/admin" className="hover:text-newspaper-red">
          Admin
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">Directory</span>
      </nav>

      <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
        Admin — Directory Management
      </h1>
      <p className="text-muted mb-6">
        Publish a new Directory PDF release: a title, optional description,
        release date, and the PDF file.
      </p>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm mb-4">
          {error}
        </div>
      )}

      {showForm ? (
        <form onSubmit={handleSubmit} className="bg-cream border-2 border-newspaper-red p-4 sm:p-6 mb-8 space-y-4">
          <div>
            <label htmlFor="dir-title" className="block text-sm font-semibold text-charcoal mb-1">
              Title *
            </label>
            <input
              id="dir-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Directory Release — July 2026"
              className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
            />
          </div>

          <div>
            <label htmlFor="dir-description" className="block text-sm font-semibold text-charcoal mb-1">
              Description
            </label>
            <textarea
              id="dir-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What's in this release..."
              className="w-full border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red resize-vertical"
            />
          </div>

          <div>
            <label htmlFor="dir-date" className="block text-sm font-semibold text-charcoal mb-1">
              Release Date
            </label>
            <input
              id="dir-date"
              type="date"
              value={releaseDate}
              onChange={(e) => setReleaseDate(e.target.value)}
              className="w-full sm:w-64 border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
            />
          </div>

          <div>
            <label htmlFor="dir-pdf" className="block text-sm font-semibold text-charcoal mb-1">
              PDF *
            </label>
            <input
              id="dir-pdf"
              type="file"
              accept=".pdf"
              required
              onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
              className="w-full border border-border px-3 py-2 text-sm bg-white file:mr-3 file:py-1 file:px-3 file:border-0 file:bg-newspaper-red file:text-white file:text-xs file:font-semibold file:cursor-pointer"
            />
          </div>

          {submitting && stage && (
            <div className="bg-white border border-border px-4 py-3 text-sm space-y-2">
              <p className="text-charcoal">{stage}</p>
              <div className="h-1.5 w-full bg-border rounded-full overflow-hidden">
                <div
                  className={`h-full bg-newspaper-red transition-all duration-150 ${
                    progress >= 100 ? "animate-pulse" : ""
                  }`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {formError && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm">
              {formError}
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="bg-newspaper-red text-white px-6 py-2.5 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors disabled:opacity-50"
            >
              {submitting ? (stage || "Saving...") : "Publish Release"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-medium text-muted border border-border hover:bg-cream-dark transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="mb-8 px-6 py-2 bg-newspaper-red text-white rounded hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-newspaper-red"
        >
          + New Directory Release
        </button>
      )}

      {loading ? (
        <p className="text-center text-muted py-12">Loading...</p>
      ) : (
        <div className="space-y-4">
          {releases.map((release) => (
            <div key={release.id} className="border border-border p-4 rounded flex justify-between items-start gap-3">
              <div className="flex-1 min-w-0">
                <h3 className="text-lg font-bold text-newspaper-red mb-1">{release.title}</h3>
                {release.description && (
                  <p className="text-sm text-charcoal mb-1">{release.description}</p>
                )}
                <p className="text-xs text-muted">
                  {release.releaseDate
                    ? new Date(release.releaseDate).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "No release date set"}
                </p>
                <a
                  href={release.pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-newspaper-red hover:underline"
                >
                  View PDF →
                </a>
              </div>
              <button
                onClick={() => handleDelete(release.id)}
                className="shrink-0 px-3 py-1 bg-gray-500 text-white text-xs rounded hover:bg-gray-600"
              >
                Delete
              </button>
            </div>
          ))}
          {releases.length === 0 && (
            <p className="text-center text-muted py-12">No directory releases yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
