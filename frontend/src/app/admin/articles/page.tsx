"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";

interface Article {
  id: number;
  title: string;
  createdAt: string;
  isPublished: boolean;
  isHighlighted: boolean;
  edition?: { title: string } | null;
}

export default function AdminArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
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

  const sortedArticles = [...articles].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-4xl font-bold text-newspaper-red">
          Admin — Article Management
        </h1>
        <Link
          href="/admin/articles/new"
          className="bg-newspaper-red text-white px-4 py-2 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors"
        >
          + New Article
        </Link>
      </div>
      <p className="text-muted mb-8">
        Article list — change publish status, highlight, or delete an article.
      </p>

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
                    {article.edition?.title || "—"}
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
        <p className="text-center text-muted py-12">No articles found.</p>
      )}
    </div>
  );
}
