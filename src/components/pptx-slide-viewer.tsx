"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Loader2, Presentation } from "lucide-react";
import type { PptxSlidePreview } from "@/lib/pptx-preview";

interface PreviewResponse {
  format: "pdf" | "image" | "pptx" | "binary";
  fileName: string;
  previewUrl?: string;
  slides?: PptxSlidePreview[];
  message?: string;
}

interface PptxSlideViewerProps {
  previewEndpoint: string;
  fileName: string;
  mimeType?: string;
  fallbackPreviewUrl: string;
  title: string;
}

export function PptxSlideViewer({
  previewEndpoint,
  fileName,
  mimeType = "",
  fallbackPreviewUrl,
  title,
}: PptxSlideViewerProps) {
  const lower = fileName.toLowerCase();
  const isPdf = mimeType.includes("pdf") || lower.endsWith(".pdf");
  const isImage = mimeType.startsWith("image/");
  const isPptx =
    lower.endsWith(".pptx") || mimeType.includes("presentationml.presentation");

  const [result, setResult] = useState<{
    endpoint: string;
    payload: PreviewResponse;
  } | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const loading = isPptx && result?.endpoint !== previewEndpoint;
  const data = result?.endpoint === previewEndpoint ? result.payload : null;

  useEffect(() => {
    if (!isPptx) return;
    let cancelled = false;
    fetch(previewEndpoint)
      .then(async (res) => {
        if (!res.ok) throw new Error("Preview unavailable.");
        return (await res.json()) as PreviewResponse;
      })
      .then((json) => {
        if (!cancelled) {
          setResult({ endpoint: previewEndpoint, payload: json });
          setActiveSlideIdx(0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResult({
            endpoint: previewEndpoint,
            payload: {
              format: "binary",
              fileName,
              previewUrl: fallbackPreviewUrl,
            },
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isPptx, previewEndpoint, fileName, fallbackPreviewUrl]);

  if (isPdf) {
    return (
      <iframe
        src={fallbackPreviewUrl}
        title={title}
        className="h-[540px] w-full rounded-xl"
      />
    );
  }

  if (isImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fallbackPreviewUrl}
        alt={title}
        className="mx-auto max-h-[540px] object-contain"
      />
    );
  }

  if (isPptx) {
    if (loading) {
      return (
        <div className="flex h-72 flex-col items-center justify-center gap-2 text-xs text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span>Rendering slide preview for {fileName}...</span>
        </div>
      );
    }

    const slides = data?.slides ?? [];
    if (data?.format === "pptx" && slides.length > 0) {
      const current = slides[activeSlideIdx] ?? slides[0];
      return (
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Presentation className="h-4 w-4 text-accent" />
              <span className="font-semibold text-ink">
                Slide {activeSlideIdx + 1} of {slides.length}
              </span>
              <span className="font-mono text-[11px]">({fileName})</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={activeSlideIdx === 0}
                onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1 text-xs font-medium text-ink transition hover:border-line-strong disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={activeSlideIdx >= slides.length - 1}
                onClick={() =>
                  setActiveSlideIdx((i) => Math.min(slides.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1 text-xs font-medium text-ink transition hover:border-line-strong disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="min-h-[300px] rounded-2xl border border-line-strong bg-gradient-to-br from-bg-elev via-bg-elev to-accent/[0.06] p-6 sm:p-8">
            <div className="border-b border-line pb-3">
              <span className="font-mono text-[10px] uppercase tracking-wider text-accent">
                Slide {current.slideNumber}
              </span>
              <h3 className="mt-1 text-xl font-bold tracking-tight text-ink">
                {current.title}
              </h3>
            </div>

            {current.lines.length > 0 ? (
              <ul className="mt-4 space-y-2 text-sm text-ink-muted">
                {current.lines.map((line, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-xs italic text-ink-muted">
                This slide contains visual/graphic content with no extracted body
                text. Download the file to view full formatting and diagrams.
              </p>
            )}

            {current.notes && (
              <div className="mt-6 rounded-xl border border-line bg-bg-subtle/60 p-3 text-xs">
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  Speaker Notes
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink-muted">
                  {current.notes}
                </p>
              </div>
            )}
          </div>

          {slides.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {slides.map((s, idx) => (
                <button
                  key={s.slideNumber}
                  type="button"
                  onClick={() => setActiveSlideIdx(idx)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    idx === activeSlideIdx
                      ? "border-accent bg-accent text-accent-ink"
                      : "border-line bg-bg-elev text-ink-muted hover:text-ink"
                  }`}
                >
                  {s.slideNumber}. {s.title.slice(0, 22)}
                  {s.title.length > 22 ? "…" : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div className="flex flex-col items-center justify-center gap-2 p-8 text-center text-sm text-ink-muted">
      <FileText className="h-8 w-8 text-accent" />
      <p>
        In-browser preview is available for PDFs, images, and PPTX decks. Use
        the Download button to open <span className="font-mono text-ink">{fileName}</span>.
      </p>
    </div>
  );
}
