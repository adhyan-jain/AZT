"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchArticles, fetchEditions } from "@/lib/api";
import { Article, Edition } from "@/types";

function IconPlus() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14m-7-7h14" />
    </svg>
  );
}

function IconEdit() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.5-9.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

function IconChart() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18M8 17V9m5 8V5m5 12v-6" />
    </svg>
  );
}

function IconMapPin() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function IconKey() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4v-3l5.257-5.257A6 6 0 1121 9z" />
    </svg>
  );
}

function IconChevron() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-4 h-4 shrink-0">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
    </svg>
  );
}

const managementLinks = [
  {
    href: "/admin/articles",
    icon: IconChart,
    title: "Article Scores",
    description: "Set article priority and score",
  },
  {
    href: "/admin/directory",
    icon: IconMapPin,
    title: "Directory",
    description: "Publish directory PDF releases",
  },
  {
    href: "/admin/users",
    icon: IconKey,
    title: "Admin Access",
    description: "Grant or remove admin access by email",
  },
];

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
  const needsEditionCount = articles.filter((a) => !a.edition && !a.standalone).length;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Admin Header */}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-border">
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
          className="text-sm text-newspaper-red hover:underline font-medium whitespace-nowrap"
        >
          ← View Website
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-border border border-border mb-8">
        <div className="bg-white p-5">
          <p className="text-xs uppercase tracking-wide text-muted mb-1.5">Editions</p>
          <p className="text-2xl sm:text-3xl font-bold text-charcoal">{editions.length}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs uppercase tracking-wide text-muted mb-1.5">Total Articles</p>
          <p className="text-2xl sm:text-3xl font-bold text-charcoal">{totalArticles}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs uppercase tracking-wide text-muted mb-1.5">Published</p>
          <p className="text-2xl sm:text-3xl font-bold text-newspaper-red">{publishedArticles}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs uppercase tracking-wide text-muted mb-1.5">Needs Edition</p>
          <p className="text-2xl sm:text-3xl font-bold text-gold-dark">{needsEditionCount}</p>
        </div>
      </div>

      {/* Primary actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <Link
          href="/admin/editions/new"
          className="flex items-center gap-4 bg-newspaper-red text-white p-5 hover:bg-newspaper-red-dark transition-colors"
          id="admin-new-edition"
        >
          <span className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
            <IconPlus />
          </span>
          <span>
            <span className="block text-base font-bold">New Edition</span>
            <span className="block text-sm text-white/80 mt-0.5">Upload PDF and cover image</span>
          </span>
        </Link>
        <Link
          href="/admin/articles/new"
          className="flex items-center gap-4 bg-charcoal text-white p-5 hover:bg-charcoal-light transition-colors"
          id="admin-new-article"
        >
          <span className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
            <IconEdit />
          </span>
          <span>
            <span className="block text-base font-bold">New Article</span>
            <span className="block text-sm text-white/80 mt-0.5">Write and publish an article</span>
          </span>
        </Link>
      </div>

      {/* Management links */}
      <div className="mb-8">
        <h2 className="section-title mb-3">Manage</h2>
        <div className="bg-white border border-border divide-y divide-border">
          {managementLinks.map(({ href, icon: Icon, title, description }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-4 p-4 hover:bg-cream-dark transition-colors group"
            >
              <span className="w-10 h-10 rounded-full bg-cream-dark flex items-center justify-center text-charcoal group-hover:bg-newspaper-red group-hover:text-white transition-colors shrink-0">
                <Icon />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-charcoal">{title}</span>
                <span className="block text-xs text-muted mt-0.5">{description}</span>
              </span>
              <span className="text-muted group-hover:text-newspaper-red transition-colors">
                <IconChevron />
              </span>
            </Link>
          ))}
        </div>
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
        <div className="bg-white border border-border overflow-hidden overflow-x-auto">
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
              {editions.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-muted">
                    No editions yet.
                  </td>
                </tr>
              )}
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
        <div className="bg-white border border-border overflow-hidden overflow-x-auto">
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
              {articles.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-muted">
                    No articles yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
