import Link from "next/link";
import { mockEditions } from "@/lib/mock-data";

export default function AdminEditionsPage() {
  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <nav className="text-sm text-muted mb-2">
            <Link href="/admin" className="hover:text-newspaper-red">
              एडमिन
            </Link>
            <span className="mx-2">›</span>
            <span className="text-charcoal font-medium">संस्करण</span>
          </nav>
          <h1 className="font-heading text-2xl font-bold text-charcoal">
            सभी संस्करण
          </h1>
        </div>
        <Link
          href="/admin/editions/new"
          className="bg-newspaper-red text-white px-4 py-2 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors"
        >
          + नया संस्करण
        </Link>
      </div>

      <div className="bg-white border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-cream-dark">
            <tr>
              <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                शीर्षक
              </th>
              <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                Slug
              </th>
              <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                अवधि
              </th>
              <th className="text-left px-4 py-2.5 font-semibold text-charcoal">
                कार्रवाई
              </th>
            </tr>
          </thead>
          <tbody>
            {mockEditions.map((edition) => (
              <tr key={edition.id} className="border-t border-border hover:bg-cream/50">
                <td className="px-4 py-3 font-medium">{edition.title}</td>
                <td className="px-4 py-3 text-muted text-xs font-mono">
                  {edition.slug}
                </td>
                <td className="px-4 py-3 text-muted text-xs">
                  {new Date(edition.startDate).toLocaleDateString("hi-IN")} –{" "}
                  {new Date(edition.endDate).toLocaleDateString("hi-IN")}
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/epaper/${edition.slug}`}
                    className="text-newspaper-red hover:underline text-xs font-medium mr-3"
                  >
                    देखें
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {mockEditions.length === 0 && (
        <p className="text-center text-muted py-12">कोई संस्करण नहीं मिला।</p>
      )}
    </div>
  );
}
