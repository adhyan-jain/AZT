import Link from "next/link";
import { Edition } from "@/types";
import { getImageUrl } from "@/lib/api";

interface EditionCardProps {
  edition: Edition;
  variant?: "default" | "large";
}

export default function EditionCard({
  edition,
  variant = "default",
}: EditionCardProps) {
  const startDateStr = new Date(edition.startDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
  const endDateStr = new Date(edition.endDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  if (variant === "large") {
    return (
      <div
        className="bg-white border-2 border-newspaper-red overflow-hidden card-hover h-full flex flex-col"
        id={`edition-large-${edition.id}`}
      >
        {/* Cover image */}
        <div className="aspect-[4/5] max-h-[380px] bg-cream-dark relative flex items-center justify-center overflow-hidden">
          {edition.coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={getImageUrl(edition.coverImage)}
              alt={`${edition.title} cover`}
              className="w-full h-full object-cover"
            />
          ) : (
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
          )}
          <div className="absolute top-0 left-0 right-0 bg-newspaper-red text-white text-center py-1.5 text-xs font-bold tracking-wider uppercase">
            Latest Edition
          </div>
        </div>
        <div className="p-4 flex-1 flex flex-col">
          <h3 className="font-heading text-lg sm:text-xl font-bold text-charcoal">
            {edition.title}
          </h3>
          <p className="text-sm text-muted mt-1">
            {startDateStr} – {endDateStr}
          </p>
          <div className="flex gap-2 mt-auto pt-3">
            <Link
              href={`/digital-paper/${edition.slug}`}
              className="flex-1 bg-newspaper-red text-white text-center py-2 text-sm font-semibold hover:bg-newspaper-red-dark transition-colors rounded"
            >
              Read Digital Paper
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="bg-white border border-border overflow-hidden card-hover h-full flex flex-col"
      id={`edition-card-${edition.id}`}
    >
      {/* Cover image */}
      <div className="aspect-[4/5] bg-cream-dark relative flex items-center justify-center max-h-[280px] overflow-hidden">
        {edition.coverImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={getImageUrl(edition.coverImage)}
            alt={`${edition.title} cover`}
            className="w-full h-full object-cover"
          />
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="w-12 h-12 text-muted opacity-20"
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
        )}
      </div>
      <div className="p-3 flex-1 flex flex-col">
        <h3 className="font-heading text-sm sm:text-base font-bold text-charcoal leading-snug">
          {edition.title}
        </h3>
        <p className="text-xs text-muted mt-1">
          {startDateStr} – {endDateStr}
        </p>
        <Link
          href={`/digital-paper/${edition.slug}`}
          className="block mt-auto pt-2 bg-charcoal text-white text-center py-1.5 text-xs font-semibold hover:bg-newspaper-red transition-colors rounded"
        >
          Read Digital Paper
        </Link>
      </div>
    </div>
  );
}
