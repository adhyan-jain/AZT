"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, errorMessage } from "@/lib/api";

interface Edition {
  id: number;
  title: string;
  slug: string;
  startDate: string | null;
  endDate: string | null;
}

export default function AdminEditionsPage() {
  const [editions, setEditions] = useState<Edition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const res = await api.get<{ data: Edition[] }>("/api/editions");
        setEditions(res.data);
      } catch (err) {
        setError(errorMessage(err, "Could not load editions."));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleDelete(id: number) {
    if (!confirm("Are you sure you want to delete this edition?")) return;
    try {
      await api.delete(`/api/editions/${id}`);
      setEditions((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      alert(errorMessage(err, "Error deleting."));
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <nav className="text-sm text-muted mb-2">
            <Link href="/admin" className="hover:text-newspaper-red">
              Admin
            </Link>
            <span className="mx-2">›</span>
            <span className="text-charcoal font-medium">Editions</span>
          </nav>
          <h1 className="font-heading text-2xl font-bold text-charcoal">
            All Editions
          </h1>
        </div>
        <Link
          href="/admin/editions/new"
          className="bg-newspaper-red text-white px-4 py-2 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors"
        >
          + New Edition
        </Link>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm mb-4">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-center text-muted py-12">Loading...</p>
      ) : (
        <div className="bg-white border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-cream-dark">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                  Title
                </th>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                  Slug
                </th>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                  Duration
                </th>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {editions.map((edition) => (
                <tr key={edition.id} className="border-t border-border hover:bg-cream/50">
                  <td className="px-4 py-3 font-medium">{edition.title}</td>
                  <td className="px-4 py-3 text-muted text-xs font-mono">
                    {edition.slug}
                  </td>
                  <td className="px-4 py-3 text-muted text-xs">
                    {edition.startDate ? new Date(edition.startDate).toLocaleDateString("en-GB") : "—"}
                    {" – "}
                    {edition.endDate ? new Date(edition.endDate).toLocaleDateString("en-GB") : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/digital-paper/${edition.slug}`}
                      className="text-newspaper-red hover:underline text-xs font-medium mr-3"
                    >
                      View
                    </Link>
                    <button
                      onClick={() => handleDelete(edition.id)}
                      className="text-red-600 hover:underline text-xs font-medium"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && editions.length === 0 && (
        <p className="text-center text-muted py-12">No editions found.</p>
      )}
    </div>
  );
}
