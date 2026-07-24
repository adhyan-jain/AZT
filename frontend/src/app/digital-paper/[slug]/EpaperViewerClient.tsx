"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Edition } from "@/types";

// Dynamically import react-pdf components to avoid SSR issues (DOMMatrix not available in Node)
const PDFViewer = dynamic(() => import("./PDFViewerInner"), { ssr: false });

interface EpaperViewerClientProps {
  edition: Edition;
}

function EpaperViewerInner({ edition }: EpaperViewerClientProps) {
  const searchParams = useSearchParams();
  const initialPage = parseInt(searchParams.get("page") || "1", 10);

  const [numPages, setNumPages] = useState<number | null>(null);
  const [pageNumber, setPageNumber] = useState(initialPage);
  const [error, setError] = useState(false);

  const goToPrevPage = useCallback(() => {
    setPageNumber((prev) => Math.max(prev - 1, 1));
  }, []);

  const goToNextPage = useCallback(() => {
    setPageNumber((prev) => Math.min(prev + 1, numPages || prev));
  }, [numPages]);

  // Keyboard navigation
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        goToPrevPage();
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        goToNextPage();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goToPrevPage, goToNextPage]);

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-sm text-muted mb-4">
        <Link href="/" className="hover:text-newspaper-red">Home</Link>
        <span className="mx-2">›</span>
        <Link href="/archive" className="hover:text-newspaper-red">Archive</Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">{edition.title}</span>
      </nav>

      {/* Header */}
      <div className="mb-6">
        <h1 className="font-heading text-2xl md:text-3xl font-bold text-charcoal">
          Digital Paper — {edition.title}
        </h1>
        <p className="text-sm text-muted mt-1">
          Read the newspaper online — use arrow keys to change pages
        </p>
      </div>

      {/* PDF Viewer Area */}
      <div className="bg-white border border-border">
        {/* Controls top bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-charcoal text-white">
          <button onClick={goToPrevPage} disabled={pageNumber <= 1}
            className="px-4 py-1.5 bg-white/10 hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-sm font-medium"
            id="epaper-prev-btn">
            ← Previous
          </button>
          <div className="flex items-center gap-2 text-sm">
            <span>Page</span>
            <input type="number" min={1} max={numPages || 1} value={pageNumber}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (val >= 1 && val <= (numPages || 1)) setPageNumber(val);
              }}
              className="w-14 bg-white/10 border border-white/20 text-center py-0.5 text-white"
              id="epaper-page-input" />
            <span>/ {numPages || "..."}</span>
          </div>
          <button onClick={goToNextPage} disabled={pageNumber >= (numPages || 1)}
            className="px-4 py-1.5 bg-white/10 hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-sm font-medium"
            id="epaper-next-btn">
            Next →
          </button>
        </div>

        {/* PDF Content */}
        <div className="flex justify-center py-4 min-h-[600px] bg-gray-100">
          {error ? (
            <div className="flex flex-col items-center justify-center text-center p-8">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-16 h-16 text-muted opacity-30 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <h2 className="text-lg font-bold text-charcoal mb-2">Could not load PDF</h2>
              <p className="text-sm text-muted max-w-md">
                This is a demo. The actual PDF file is not yet available. The PDF will appear here once the backend is set up.
              </p>
              <p className="text-xs text-muted mt-3 bg-cream-dark px-4 py-2">
                Requested page: <strong>{pageNumber}</strong> | File: <code className="text-newspaper-red">{edition.pdfUrl}</code>
              </p>
            </div>
          ) : (
            <PDFViewer
              fileUrl={edition.pdfUrl}
              pageNumber={pageNumber}
              initialPage={initialPage}
              onLoadSuccess={(n: number) => {
                setNumPages(n);
                if (initialPage > n) setPageNumber(n);
              }}
              onLoadError={() => setError(true)}
            />
          )}
        </div>

        {/* Controls bottom bar */}
        <div className="flex items-center justify-center gap-4 px-4 py-3 bg-cream-dark border-t border-border text-sm text-muted">
          <span>Page {pageNumber} / {numPages || "..."}</span>
          <span>•</span>
          <span>{edition.title}</span>
        </div>
      </div>
    </div>
  );
}

export default function EpaperViewerClient({ edition }: EpaperViewerClientProps) {
  return (
    <Suspense fallback={
      <div className="max-w-6xl mx-auto px-4 py-12 text-center">
        <div className="w-10 h-10 border-4 border-newspaper-red border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-muted">Loading...</p>
      </div>
    }>
      <EpaperViewerInner edition={edition} />
    </Suspense>
  );
}
