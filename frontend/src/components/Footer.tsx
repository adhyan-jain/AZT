import Link from "next/link";

export default function Footer() {
  return (
    <footer className="bg-charcoal text-white mt-auto">
      <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {/* Brand */}
          <div>
            <h3 className="font-heading text-2xl font-bold text-newspaper-red-light mb-2">
              ऑल ज़ोन टाइम्स
            </h3>
            <p className="text-sm text-gray-400 leading-relaxed">
              All Zone Times — Delhi NCR's community-oriented monthly Hindi
              newspaper. Locality and community reporting with curated coverage.
            </p>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="text-gold font-semibold text-sm mb-3 uppercase tracking-wider">
              Quick Links
            </h4>
            <ul className="space-y-1.5 text-sm">
              <li>
                <Link
                  href="/"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/newspapers"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Digital Paper
                </Link>
              </li>
              <li>
                <Link
                  href="/articles"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Recent News
                </Link>
              </li>
              <li>
                <Link
                  href="/communities"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Communities
                </Link>
              </li>
              <li>
                <Link
                  href="/localities"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Localities
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-gold font-semibold text-sm mb-3 uppercase tracking-wider">
              Contact
            </h4>
            <p className="text-sm text-gray-400 leading-relaxed">
              Email: contact@allzonetimes.com
              <br />
              Phone: +91 XXXXX XXXXX
            </p>
          </div>
        </div>

        <hr className="border-charcoal-light my-6" />

        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2 text-xs text-gray-500">
          <p>
            © {new Date().getFullYear()} All Zone Times. All rights reserved.
          </p>
          <p>All Zone Times — A Monthly Hindi Newspaper</p>
        </div>
      </div>
    </footer>
  );
}
