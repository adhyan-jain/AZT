"use client";

import { useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

// Newspaper PDFs can run 200MB+. pdf.js only ever streams the bytes it needs
// for the visible page (via HTTP Range requests — S3 supports these
// natively), but the default 64KB chunk size means a multi-MB page image
// needs dozens of round trips to assemble. A larger chunk trades a slightly
// bigger single fetch for far fewer round trips, which matters most on
// higher-latency connections to the S3 region.
const documentOptions = {
  rangeChunkSize: 1024 * 1024, // 1MB
};

interface PDFViewerInnerProps {
  fileUrl: string;
  pageNumber: number;
  initialPage: number;
  onLoadSuccess: (numPages: number) => void;
  onLoadError: () => void;
}

export default function PDFViewerInner({
  fileUrl,
  pageNumber,
  onLoadSuccess,
  onLoadError,
}: PDFViewerInnerProps) {
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);

  const percent =
    progress && progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : null;
  const loadedMb = progress ? (progress.loaded / 1024 / 1024).toFixed(1) : null;
  const totalMb = progress ? (progress.total / 1024 / 1024).toFixed(1) : null;

  return (
    <Document
      file={fileUrl}
      options={documentOptions}
      onLoadProgress={setProgress}
      onLoadSuccess={({ numPages }) => onLoadSuccess(numPages)}
      onLoadError={onLoadError}
      loading={
        <div className="flex items-center justify-center p-12">
          <div className="text-center w-64">
            <div className="w-10 h-10 border-4 border-newspaper-red border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-muted">
              {percent !== null ? `Loading PDF... ${percent}%` : "Loading PDF..."}
            </p>
            {loadedMb && totalMb && (
              <>
                <div className="h-1.5 w-full bg-border rounded-full overflow-hidden mt-2">
                  <div
                    className="h-full bg-newspaper-red transition-all duration-150"
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <p className="text-xs text-muted mt-1.5">
                  {loadedMb} / {totalMb} MB — this page has a large embedded
                  image, so the first load can take a while
                </p>
              </>
            )}
          </div>
        </div>
      }
    >
      <Page
        pageNumber={pageNumber}
        width={Math.min(800, typeof window !== "undefined" ? window.innerWidth - 64 : 800)}
        renderTextLayer={true}
        renderAnnotationLayer={true}
      />
    </Document>
  );
}
