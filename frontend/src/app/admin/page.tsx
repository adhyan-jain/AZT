"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchArticles, fetchEditions } from "@/lib/api";
import { Article, Edition } from "@/types";

export default function AdminDashboard() {
  const [editions, setEditions] = useState<Edition[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [totalArticles, setTotalArticles] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      const [editionsRes, articlesRes] = await Promise.all([
        fetchEditions(),
        fetchArticles({ limit: 100 }),
      ]);
      if (!active) return;
      setEditions(editionsRes.data ?? []);
      setArticles(articlesRes.data ?? []);
      setTotalArticles(articlesRes.total ?? (articlesRes.data ?? []).length);
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  const publishedArticles = articles.filter((a) => a.isPublished).length;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Admin Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="font-heading text-2xl font-bold text-charcoal">
            Admin Dashboard
          </h1>
          <p className="text-sm text-muted mt-1">
            All Zone Times — Management Panel
          </p>
        </div>
        <Link
          href="/"
          className="text-sm text-newspaper-red hover:underline font-medium"
        >
          ← View Website
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="bg-white border border-border p-5">
          <p className="text-sm text-muted mb-1">Total Editions</p>
          <p className="text-3xl font-bold text-charcoal">{editions.length}</p>
        </div>
        <div className="bg-white border border-border p-5">
          <p className="text-sm text-muted mb-1">Total Articles</p>
          <p className="text-3xl font-bold text-charcoal">{totalArticles}</p>
        </div>
        <div className="bg-white border border-border p-5">
          <p className="text-sm text-muted mb-1">Published Articles</p>
          <p className="text-3xl font-bold text-newspaper-red">
            {publishedArticles}
          </p>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <Link
          href="/admin/editions/new"
          className="bg-newspaper-red text-white p-5 hover:bg-newspaper-red-dark transition-colors group"
          id="admin-new-edition"
        >
          <h3 className="text-lg font-bold mb-1">+ New Edition</h3>
          <p className="text-sm text-white/80">Upload PDF and cover image</p>
        </Link>
        <Link
          href="/admin/articles/new"
          className="bg-charcoal text-white p-5 hover:bg-charcoal-light transition-colors group"
          id="admin-new-article"
        >
          <h3 className="text-lg font-bold mb-1">+ New Article</h3>
          <p className="text-sm text-white/80">Write and publish an article</p>
        </Link>
      </div>

      {/* Management Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <Link
          href="/admin/articles"
          className="bg-blue-600 text-white p-5 hover:bg-blue-700 transition-colors group"
        >
          <h3 className="text-lg font-bold mb-1">📊 Manage Article Scores</h3>
          <p className="text-sm text-white/80">
            Set article priority and score
          </p>
        </Link>
        <Link
          href="/admin/directory"
          className="bg-purple-600 text-white p-5 hover:bg-purple-700 transition-colors group"
        >
          <h3 className="text-lg font-bold mb-1">📍 Manage Directory</h3>
          <p className="text-sm text-white/80">
            Publish directory PDF releases
          </p>
        </Link>
        <Link
          href="/admin/users"
          className="bg-teal-600 text-white p-5 hover:bg-teal-700 transition-colors group"
        >
          <h3 className="text-lg font-bold mb-1">🔑 Admin Access</h3>
          <p className="text-sm text-white/80">
            Grant or remove admin access by email
          </p>
        </Link>
      </div>

      {/* Recent Editions */}
      <section className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <h2 className="section-title">Recent Editions</h2>
          <Link
            href="/admin/editions"
            className="text-sm text-newspaper-red hover:underline"
          >
            View all →
          </Link>
        </div>
        <div className="bg-white border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-cream-dark">
              <tr>
                <th className="text-left px-4 py-2 font-semibold text-charcoal">
                  Title
                </th>
                <th className="text-left px-4 py-2 font-semibold text-charcoal">
                  Period
                </th>
                <th className="text-left px-4 py-2 font-semibold text-charcoal">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {editions.slice(0, 5).map((edition) => (
                <tr key={edition.id} className="border-t border-border">
                  <td className="px-4 py-2.5 font-medium">{edition.title}</td>
                  <td className="px-4 py-2.5 text-muted">
                    {new Date(edition.startDate).toLocaleDateString("en-GB")} –{" "}
                    {new Date(edition.endDate).toLocaleDateString("en-GB")}
                  </td>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/digital-paper/${edition.slug}`}
                      className="text-newspaper-red hover:underline text-xs font-medium"
                    >
                      View Digital Paper
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Articles */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="section-title">Recent Articles</h2>
          <Link
            href="/admin/articles"
            className="text-sm text-newspaper-red hover:underline"
          >
            View all →
          </Link>
        </div>
        <div className="bg-white border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-cream-dark">
              <tr>
                <th className="text-left px-4 py-2 font-semibold text-charcoal">
                  Title
                </th>
                <th className="text-left px-4 py-2 font-semibold text-charcoal">
                  Edition
                </th>
                <th className="text-left px-4 py-2 font-semibold text-charcoal">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {articles.slice(0, 5).map((article) => (
                <tr key={article.id} className="border-t border-border">
                  <td className="px-4 py-2.5 font-medium max-w-xs truncate">
                    {article.title}
                  </td>
                  <td className="px-4 py-2.5 text-muted text-xs">
                    {article.edition?.title || "-"}
                  </td>
                  <td className="px-4 py-2.5">
                    {article.isPublished ? (
                      <span className="text-xs bg-green-100 text-green-800 px-2 py-0.5 font-medium">
                        Published
                      </span>
                    ) : (
                      <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-0.5 font-medium">
                        Draft
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
