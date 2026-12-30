"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface AdminUser {
  id: number;
  email: string;
  name: string | null;
  role: "ADMIN" | "VIEWER";
  createdAt: string;
}

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formMessage, setFormMessage] = useState("");
  const [formError, setFormError] = useState("");

  async function load() {
    try {
      const res = await api.get<{ data: AdminUser[] }>("/api/users");
      setUsers(res.data);
    } catch (err) {
      setError(errorMessage(err, "Could not load users."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  async function handlePromote(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormMessage("");
    setFormError("");
    try {
      const res = await api.put<{ data: AdminUser }>("/api/users/role", {
        email: email.trim(),
        role: "ADMIN",
      });
      setFormMessage(`${res.data.email} is now an admin.`);
      setEmail("");
      await load();
    } catch (err) {
      setFormError(errorMessage(err, "Could not update access."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(target: AdminUser) {
    if (!confirm(`Remove admin access from ${target.email}?`)) return;
    try {
      await api.put("/api/users/role", { email: target.email, role: "VIEWER" });
      await load();
    } catch (err) {
      alert(errorMessage(err, "Could not update access."));
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <nav className="text-sm text-muted mb-4">
        <Link href="/admin" className="hover:text-newspaper-red">
          Admin
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">Users</span>
      </nav>

      <h1 className="font-heading text-2xl font-bold text-charcoal mb-2">
        Admin Access
      </h1>
      <p className="text-muted mb-6 text-sm">
        Grant admin access to an account by email. The person must already
        have signed up — this doesn&apos;t create an account for them.
      </p>

      <form onSubmit={handlePromote} className="flex flex-col sm:flex-row gap-2 mb-4">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="someone@example.com"
          className="flex-1 border border-border px-3 py-2 text-sm bg-white focus:outline-none focus:border-newspaper-red"
        />
        <button
          type="submit"
          disabled={submitting}
          className="bg-newspaper-red text-white px-5 py-2 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors disabled:opacity-50"
        >
          {submitting ? "Saving..." : "Make Admin"}
        </button>
      </form>

      {formMessage && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-2.5 text-sm mb-4">
          {formMessage}
        </div>
      )}
      {formError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm mb-4">
          {formError}
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-sm mb-4">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-center text-muted py-12">Loading...</p>
      ) : (
        <div className="border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-cream-dark">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">Email</th>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">Name</th>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">Role</th>
                <th className="text-left px-4 py-2.5 font-semibold text-charcoal">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-border">
                  <td className="px-4 py-2.5 font-medium">{u.email}</td>
                  <td className="px-4 py-2.5 text-muted">{u.name || "—"}</td>
                  <td className="px-4 py-2.5">
                    {u.role === "ADMIN" ? (
                      <span className="text-xs bg-newspaper-red text-white px-2 py-0.5 font-medium rounded">
                        Admin
                      </span>
                    ) : (
                      <span className="text-xs bg-cream-dark text-muted px-2 py-0.5 font-medium rounded">
                        Viewer
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {u.role === "ADMIN" ? (
                      <button
                        onClick={() => handleRevoke(u)}
                        disabled={u.id === currentUser?.id}
                        className="text-xs text-red-600 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                        title={u.id === currentUser?.id ? "You can't remove your own access" : undefined}
                      >
                        Remove admin
                      </button>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && users.length === 0 && (
        <p className="text-center text-muted py-12">No users yet.</p>
      )}
    </div>
  );
}
