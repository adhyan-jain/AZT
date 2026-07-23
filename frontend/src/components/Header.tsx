"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth";

export default function Header() {
  const { user, isAdmin, logout } = useAuth();

  return (
    <header>
      <div className="bg-cream border-b-2 border-charcoal px-3 sm:px-4 py-3 sm:py-4">
        <div className="max-w-6xl mx-auto flex justify-center">
          <Link href="/" className="inline-block text-center">
            <h1 className="font-heading text-3xl sm:text-4xl md:text-5xl font-bold text-newspaper-red tracking-tight leading-tight">
              ऑल ज़ोन टाइम्स
            </h1>
          </Link>
        </div>
      </div>

      <nav
        className="sticky top-0 z-40 bg-charcoal text-white shadow-[0_2px_0_rgba(0,0,0,0.08)]"
        id="main-navigation"
      >
        <div className="max-w-6xl mx-auto px-2 sm:px-4">
          <ul className="flex items-center justify-start gap-0 text-xs sm:text-sm font-medium overflow-x-auto whitespace-nowrap">
            <li>
              <Link
                href="/"
                className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
              >
                Home
              </Link>
            </li>
            <li>
              <Link
                href="/newspapers"
                className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
              >
                Digital Paper
              </Link>
            </li>
            <li>
              <Link
                href="/communities"
                className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
              >
                Communities
              </Link>
            </li>
            <li>
              <Link
                href="/localities"
                className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
              >
                Localities
              </Link>
            </li>
            <li>
              <Link
                href="/categories"
                className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
              >
                Categories
              </Link>
            </li>
            <li>
              <Link
                href="/articles"
                className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
              >
                Recent News
              </Link>
            </li>

            <li className="ml-auto flex items-center">
              {!user && (
                <Link
                  href="/login"
                  className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
                >
                  Login
                </Link>
              )}
              {user && (
                <span className="flex items-center">
                  <span className="px-3 sm:px-4 py-2.5 text-white/90">
                    {user.name || user.email}
                  </span>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
                    >
                      Admin Dashboard
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={logout}
                    className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
                  >
                    Logout
                  </button>
                </span>
              )}
            </li>
          </ul>
        </div>
      </nav>
    </header>
  );
}
