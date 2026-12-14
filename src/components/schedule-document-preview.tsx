"use client";

import { Download, ExternalLink, FileText } from "lucide-react";
import { PptxSlideViewer } from "@/components/pptx-slide-viewer";
import { triggerBrowserDownload } from "@/lib/client-upload";

interface ScheduleDocumentViewerProps {
  scheduleId: string;
  title: string;
  fileName: string;
  mimeType: string;
  previewUrl: string;
  downloadUrl: string;
}

export function ScheduleDocumentViewer({
  scheduleId,
  title,
  fileName,
  mimeType,
  previewUrl,
  downloadUrl,
}: ScheduleDocumentViewerProps) {
  const lower = fileName.toLowerCase();
  const supportsDirectOpen =
    mimeType.includes("pdf") ||
    mimeType.startsWith("image/") ||
    lower.endsWith(".pdf") ||
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp");

  async function handleDownload() {
    if (downloadUrl) {
      triggerBrowserDownload(downloadUrl, fileName, true);
      return;
    }
    const res = await fetch(`/api/schedules/${scheduleId}/document?download=1`);
    const json = await res.json();
    if (res.ok && json.downloadUrl) {
      triggerBrowserDownload(json.downloadUrl, json.fileName ?? fileName, true);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <FileText className="h-4 w-4 text-accent" />
          <span className="font-mono font-medium text-ink">{fileName}</span>
        </div>
        <div className="flex items-center gap-2">
          {supportsDirectOpen && (
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-bg-subtle"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open
            </a>
          )}
          <button
            type="button"
            onClick={() => void handleDownload()}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink transition hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" /> Download
          </button>
        </div>
      </div>

      <PptxSlideViewer
        previewEndpoint={`/api/schedules/${scheduleId}/document`}
        fileName={fileName}
        mimeType={mimeType}
        fallbackPreviewUrl={previewUrl}
        title={title}
      />
    </div>
  );
}
