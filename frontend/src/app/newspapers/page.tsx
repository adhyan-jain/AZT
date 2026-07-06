import Link from "next/link";
import { Metadata } from "next";
import EditionCard from "@/components/EditionCard";
import { mockEditions } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Digital Paper",
  description: "ऑल ज़ोन टाइम्स के सभी प्रकाशित संस्करण देखें",
};

export default function NewspapersPage() {
  const allEditions = [...mockEditions].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Page Header */}
      <section className="mb-8">
        <h1 className="text-4xl font-bold text-newspaper-red mb-2">Digital Paper</h1>
        <p className="text-muted">
          ऑल ज़ोन टाइम्स के सभी प्रकाशित Digital Paper यहाँ उपलब्ध हैं।
        </p>
      </section>

      <hr className="newspaper-divider" />

      {/* Editions Grid */}
      <section className="py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {allEditions.map((edition) => (
            <EditionCard key={edition.id} edition={edition} variant="large" />
          ))}
        </div>

        {allEditions.length === 0 && (
          <div className="text-center py-12">
            <p className="text-muted text-lg">कोई Digital Paper उपलब्ध नहीं है।</p>
          </div>
        )}
      </section>

      <hr className="newspaper-divider" />

      {/* CTA Section */}
      <section className="py-8 text-center">
        <p className="text-muted mb-4">
          नए Digital Paper के लिए हमारे समाचार पत्र को सदस्य बनें।
        </p>
        <Link
          href="/about"
          className="inline-block px-6 py-2.5 bg-newspaper-red text-white font-medium rounded hover:bg-red-700 transition-colors"
        >
          Learn More
        </Link>
      </section>
    </div>
  );
}
