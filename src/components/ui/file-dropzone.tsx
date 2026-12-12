"use client";

import { useRef, useState } from "react";
import { CloudUpload, FileCheck2, RefreshCw, X } from "lucide-react";

interface FileDropzoneProps {
  file: File | null;
  onFileSelect: (file: File | null) => void;
  accept?: string;
  allowedExtensions?: readonly string[];
  maxUploadMb?: number;
  disabled?: boolean;
  label?: string;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileDropzone({
  file,
  onFileSelect,
  accept,
  allowedExtensions = [],
  maxUploadMb,
  disabled = false,
  label = "Attach Study Material *",
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function openPicker() {
    if (disabled) return;
    inputRef.current?.click();
  }

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    onFileSelect(files[0]);
  }

  const extLabel = file
    ? file.name.split(".").pop()?.toUpperCase() || "FILE"
    : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
          {label}
        </label>
        {maxUploadMb !== undefined && (
          <span className="font-mono text-[11px] text-ink-muted">
            Max {maxUploadMb} MB per file
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
        className="sr-only"
      />

      {!file ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          onClick={openPicker}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openPicker();
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!disabled) handleFiles(e.dataTransfer.files);
          }}
          className={`group flex min-h-[176px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            dragging
              ? "border-accent bg-accent/10 shadow-[0_0_0_4px_var(--glow)]"
              : "border-line-strong bg-bg-subtle/60 hover:border-accent/65 hover:bg-bg-subtle"
          } ${disabled ? "pointer-events-none opacity-60" : ""}`}
        >
          <span
            className={`flex h-14 w-14 items-center justify-center rounded-2xl border transition-transform duration-200 group-hover:scale-105 ${
              dragging
                ? "border-accent/40 bg-accent/20 text-accent"
                : "border-line bg-bg-elev text-accent shadow-sm"
            }`}
          >
            <CloudUpload className="h-7 w-7" />
          </span>

          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink sm:text-base">
              Drop your file here, or{" "}
              <span className="text-accent underline decoration-accent/40 underline-offset-4">
                click to browse
              </span>
            </p>
            {allowedExtensions.length > 0 && (
              <p className="font-mono text-xs text-ink-muted">
                Supported formats:{" "}
                {allowedExtensions.map((ext) => ext.toUpperCase()).join(" · ")}
              </p>
            )}
          </div>

          <span className="mt-1 inline-flex items-center gap-2 rounded-full border border-line bg-bg-elev px-4 py-1.5 text-xs font-semibold text-ink shadow-sm transition group-hover:border-accent/50 group-hover:text-accent">
            Choose File
          </span>
        </div>
      ) : (
        <div className="flex min-h-[112px] flex-col justify-between gap-4 rounded-2xl border border-accent/35 bg-accent/[0.06] p-5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-accent">
              <FileCheck2 className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink sm:text-base">
                {file.name}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span className="rounded-md border border-accent/25 bg-accent/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-accent">
                  {extLabel}
                </span>
                <span>{formatFileSize(file.size)}</span>
                <span className="text-emerald-400">Ready to upload</span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={openPicker}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line-strong bg-bg-elev px-4 py-1.5 text-xs font-semibold text-ink transition hover:border-accent/60 hover:text-accent disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Change File
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onFileSelect(null)}
              aria-label="Remove selected file"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3.5 py-1.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
