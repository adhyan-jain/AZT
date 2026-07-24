"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/newspapers", label: "Digital Paper" },
  { href: "/articles", label: "Browse News" },
  { href: "/directory", label: "Directory" },
  { href: "/about", label: "About" },
];

export default function Header() {
  const { user, isAdmin, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const authLinks = (onNavigate?: () => void) => (
    <>
      {!user && (
        <Link
          href="/login"
          onClick={onNavigate}
          className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
        >
          Login
        </Link>
      )}
      {user && isAdmin && (
        <>
          <Link
            href="/admin"
            onClick={onNavigate}
            className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
          >
            Admin Dashboard
          </Link>
          <button
            type="button"
            onClick={() => {
              logout();
              onNavigate?.();
            }}
            className="block w-full text-left px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
          >
            Logout
          </button>
        </>
      )}
      {user && !isAdmin && (
        <>
          <span className="block px-3 sm:px-4 py-2.5 text-white/90">
            {user.name || user.email}
          </span>
          <button
            type="button"
            onClick={() => {
              logout();
              onNavigate?.();
            }}
            className="block w-full text-left px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
          >
            Logout
          </button>
        </>
      )}
    </>
  );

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
          <div className="flex items-center justify-between md:justify-start">
            <button
              type="button"
              onClick={() => setMobileOpen((open) => !open)}
              className="md:hidden p-3 -ml-1"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
            >
              <span className="block w-5 h-0.5 bg-white mb-1.5" />
              <span className="block w-5 h-0.5 bg-white mb-1.5" />
              <span className="block w-5 h-0.5 bg-white" />
            </button>

            <ul className="hidden md:flex items-center gap-0 text-xs sm:text-sm font-medium overflow-x-auto whitespace-nowrap w-full">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li className="ml-auto flex items-center">{authLinks()}</li>
            </ul>
          </div>
        </div>

        {mobileOpen && (
          <ul className="md:hidden border-t border-white/10 text-sm font-medium">
            {navLinks.map((link) => (
              <li key={link.href} className="border-b border-white/10">
                <Link
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="block px-4 py-2.5 hover:bg-newspaper-red transition-colors"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li>{authLinks(() => setMobileOpen(false))}</li>
          </ul>
        )}
      </nav>
    </header>
  );
}
