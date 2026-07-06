import Link from "next/link";

export default function Header() {
  const today = new Date().toLocaleDateString("hi-IN", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <header>
      <div className="red-stripe" />

      <div className="bg-cream-dark border-b border-border py-1.5 px-3 sm:px-4 text-center">
        <span className="text-xs text-muted tracking-wide">
          Delhi NCR Monthly Edition · {today}
        </span>
      </div>

      <div className="bg-cream border-b-2 border-charcoal px-3 sm:px-4 py-3 sm:py-4">
        <div className="max-w-6xl mx-auto flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <Link href="/" className="inline-block">
            <h1 className="font-heading text-3xl sm:text-4xl md:text-5xl font-bold text-newspaper-red tracking-tight leading-tight">
              ऑल ज़ोन टाइम्स
            </h1>
            <p className="text-[11px] sm:text-xs md:text-sm text-muted mt-0.5 tracking-widest uppercase font-medium">
              Delhi NCR Community Newspaper
            </p>
          </Link>

          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <Link
              href="/articles"
              className="rounded-full border border-border bg-white px-3 py-1.5 text-charcoal hover:border-newspaper-red hover:text-newspaper-red transition-colors"
            >
              Latest News
            </Link>
            <Link
              href="/newspapers"
              className="rounded-full bg-newspaper-red px-3 py-1.5 font-semibold text-white hover:bg-newspaper-red-dark transition-colors"
            >
              Digital Paper
            </Link>
            <Link
              href="/admin"
              className="rounded-full border border-border px-3 py-1.5 text-charcoal hover:border-newspaper-red hover:text-newspaper-red transition-colors"
            >
              Admin Login
            </Link>
          </div>
        </div>
      </div>

      <nav
        className="sticky top-0 z-40 bg-charcoal text-white shadow-[0_2px_0_rgba(0,0,0,0.08)]"
        id="main-navigation"
      >
        <div className="max-w-6xl mx-auto px-2 sm:px-4">
          <ul className="flex items-center justify-start lg:justify-center gap-0 text-xs sm:text-sm font-medium overflow-x-auto whitespace-nowrap">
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
                href="/articles"
                className="block px-3 sm:px-4 py-2.5 hover:bg-newspaper-red transition-colors"
              >
                Recent News
              </Link>
            </li>
          </ul>
        </div>
      </nav>
    </header>
  );
}
