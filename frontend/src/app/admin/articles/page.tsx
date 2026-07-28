"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";

interface Article {
  id: number;
  title: string;
  createdAt: string;
  isPublished: boolean;
  isHighlighted: boolean;
  standalone: boolean;
  pdfPageNumber: number | null;
  edition?: { title: string; slug: string } | null;
}

type FilterTab = "all" | "needsEdition" | "standalone";

export default function AdminArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await api.get<{ data: Article[] }>(
        "/api/articles?includeUnpublished=true",
      );
      setArticles(res.data);
    } catch (err: any) {
      setError(err.message || "Could not load articles.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function togglePublish(article: Article) {
    try {
      await api.put(`/api/articles/${article.id}`, {
        isPublished: !article.isPublished,
      });
      setArticles((prev) =>
        prev.map((a) => (a.id === article.id ? { ...a, isPublished: !a.isPublished } : a)),
      );
    } catch (err: any) {
      alert(err.message || "Error updating article.");
    }
  }

  async function toggleHighlight(article: Article) {
    try {
      await api.put(`/api/articles/${article.id}`, {
        isHighlighted: !article.isHighlighted,
      });
      setArticles((prev) =>
        prev.map((a) => (a.id === article.id ? { ...a, isHighlighted: !a.isHighlighted } : a)),
      );
    } catch (err: any) {
      alert(err.message || "Error updating article.");
    }
  }

  async function handleDelete(id: number) {
    if (!confirm("Are you sure you want to delete this article?")) return;
    try {
      await api.delete(`/api/articles/${id}`);
      setArticles((prev) => prev.filter((a) => a.id !== id));
    } catch (err: any) {
      alert(err.message || "Error deleting article.");
    }
  }

  const needsEditionCount = useMemo(
    () => articles.filter((a) => !a.edition && !a.standalone).length,
    [articles],
  );
  const standaloneCount = useMemo(
    () => articles.filter((a) => a.standalone).length,
    [articles],
  );

  const filteredArticles = articles.filter((a) => {
    if (filter === "needsEdition") return !a.edition && !a.standalone;
    if (filter === "standalone") return a.standalone;
    return true;
  });

  const sortedArticles = [...filteredArticles].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const tabs: { key: FilterTab; label: string }[] = [
    { key: "all", label: `All (${articles.length})` },
    { key: "needsEdition", label: `Needs Edition (${needsEditionCount})` },
    { key: "standalone", label: `Standalone (${standaloneCount})` },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <nav className="text-sm text-muted mb-2">
        <Link href="/admin" className="hover:text-newspaper-red">
          Admin
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">Articles</span>
      </nav>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2">
        <h1 className="text-2xl sm:text-4xl font-bold text-newspaper-red">
          Admin — Article Management
        </h1>
        <Link
          href="/admin/articles/new"
          className="inline-block bg-newspaper-red text-white px-4 py-2 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors text-center"
        >
          + New Article
        </Link>
      </div>
      <p className="text-muted mb-6">
        Article list — change publish status, highlight, or delete an article.
      </p>

      {/* Filter tabs */}
      <div className="flex gap-2 mb-6 border-b border-border">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              filter === tab.key
                ? "border-newspaper-red text-newspaper-red"
                : "border-transparent text-muted hover:text-charcoal"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm mb-4">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-center text-muted py-12">Loading...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-border">
            <thead>
              <tr className="bg-charcoal text-white">
                <th className="border border-border px-4 py-2 text-left">Title</th>
                <th className="border border-border px-4 py-2 text-left">Edition</th>
                <th className="border border-border px-4 py-2 text-center">Published</th>
                <th className="border border-border px-4 py-2 text-center">Highlighted</th>
                <th className="border border-border px-4 py-2 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedArticles.map((article) => (
                <tr key={article.id} className="hover:bg-cream-dark transition-colors">
                  <td className="border border-border px-4 py-3">
                    <div className="font-medium text-charcoal flex items-center gap-1.5">
                      {article.isHighlighted && (
                        <span title="Highlighted" className="text-gold">★</span>
                      )}
                      {article.title}
                    </div>
                    <div className="text-xs text-muted mt-1">
                      {new Date(article.createdAt).toLocaleDateString("en-GB")}
                    </div>
                  </td>
                  <td className="border border-border px-4 py-3 text-sm">
                    {article.edition ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span>{article.edition.title}</span>
                        {article.pdfPageNumber && (
                          <Link
                            href={`/digital-paper/${article.edition.slug}?page=${article.pdfPageNumber}`}
                            target="_blank"
                            className="text-xs bg-newspaper-red text-white px-2 py-0.5 rounded hover:bg-newspaper-red-dark"
                          >
                            View in PDF →
                          </Link>
                        )}
                      </div>
                    ) : article.standalone ? (
                      <span className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 font-medium rounded">
                        Standalone
                      </span>
                    ) : (
                      <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-0.5 font-medium rounded">
                        Needs Edition
                      </span>
                    )}
                  </td>
                  <td className="border border-border px-4 py-3 text-center">
                    {article.isPublished ? (
                      <span className="text-green-600 font-medium">✓</span>
                    ) : (
                      <span className="text-red-600 font-medium">✗</span>
                    )}
                  </td>
                  <td className="border border-border px-4 py-3 text-center">
                    {article.isHighlighted ? (
                      <span className="text-gold font-medium">★</span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="border border-border px-4 py-3 text-center">
                    <div className="flex gap-2 justify-center flex-wrap">
                      <button
                        onClick={() => togglePublish(article)}
                        className="px-3 py-1 bg-newspaper-red text-white text-xs rounded hover:bg-red-700"
                      >
                        {article.isPublished ? "Unpublish" : "Publish"}
                      </button>
                      <button
                        onClick={() => toggleHighlight(article)}
                        className="px-3 py-1 bg-gold text-white text-xs rounded hover:opacity-90"
                      >
                        {article.isHighlighted ? "Unhighlight" : "Highlight"}
                      </button>
                      <button
                        onClick={() => handleDelete(article.id)}
                        className="px-3 py-1 bg-gray-500 text-white text-xs rounded hover:bg-gray-600"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && sortedArticles.length === 0 && (
        <p className="text-center text-muted py-12">
          {filter === "all" ? "No articles found." : "No articles match this filter."}
        </p>
      )}
    </div>
  );
}
