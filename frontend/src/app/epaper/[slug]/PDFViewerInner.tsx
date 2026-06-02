"use client";

import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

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
  return (
    <Document
      file={fileUrl}
      onLoadSuccess={({ numPages }) => onLoadSuccess(numPages)}
      onLoadError={onLoadError}
      loading={
        <div className="flex items-center justify-center p-12">
          <div className="text-center">
            <div className="w-10 h-10 border-4 border-newspaper-red border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-muted">PDF लोड हो रहा है...</p>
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
