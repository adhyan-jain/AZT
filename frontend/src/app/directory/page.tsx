import { Metadata } from "next";
import { directoryPdfs } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "Directory",
  description: "All published directory releases from All Zone Times",
};

export default function DirectoryPage() {
  const allReleases = [...directoryPdfs].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Page Header */}
      <section className="mb-8">
        <h1 className="text-4xl font-bold text-newspaper-red mb-2">Directory</h1>
        <p className="text-muted">
          All published directory releases from All Zone Times are available
          here.
        </p>
      </section>

      <hr className="newspaper-divider" />

      {/* Releases Grid */}
      <section className="py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {allReleases.map((release) => {
            const publishedStr = new Date(release.publishedAt).toLocaleDateString(
              "en-IN",
              { day: "numeric", month: "short", year: "numeric" },
            );

            return (
              <div
                key={release.id}
                className="bg-white border-2 border-newspaper-red overflow-hidden card-hover h-full flex flex-col"
              >
                <div className="aspect-[4/5] max-h-[380px] bg-cream-dark relative flex items-center justify-center">
                  <div className="text-center">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="w-16 h-16 text-muted opacity-20 mx-auto"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1}
                        d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"
                      />
                    </svg>
                    <p className="text-muted text-sm mt-2">Cover page</p>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col">
                  <h3 className="font-heading text-lg sm:text-xl font-bold text-charcoal">
                    {release.title}
                  </h3>
                  <p className="text-sm text-muted mt-1">
                    Released {publishedStr}
                  </p>
                  <p className="text-sm text-charcoal-light mt-2 line-clamp-2">
                    {release.subtitle}
                  </p>
                  <div className="flex gap-2 mt-auto pt-3">
                    <a
                      href={release.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 bg-newspaper-red text-white text-center py-2 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors rounded"
                    >
                      Open Release
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {allReleases.length === 0 && (
          <div className="text-center py-12">
            <p className="text-muted text-lg">No directory releases are available.</p>
          </div>
        )}
      </section>
    </div>
  );
}
