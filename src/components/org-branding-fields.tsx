"use client";

import { useEffect, useId, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { OrgBanner } from "@/components/ui/org-banner";
import { OrgLogo } from "@/components/ui/org-logo";
import { ORG_IMAGE_ACCEPT } from "@/lib/org-branding";

interface BrandingSlotProps {
  kind: "logo" | "banner";
  label: string;
  hint: string;
  urlValue: string;
  hasAsset: boolean;
  uploading?: boolean;
  disabled?: boolean;
  selectedFileName?: string | null;
  onUrlChange: (nextUrl: string) => void;
  onSelectFile: (file: File) => void;
  onClear: () => void;
}

function BrandingAssetSlot({
  kind,
  label,
  hint,
  urlValue,
  hasAsset,
  uploading = false,
  disabled = false,
  selectedFileName,
  onUrlChange,
  onSelectFile,
  onClear,
}: BrandingSlotProps) {
  const inputId = useId();
  const isStoredInternal =
    urlValue.startsWith("local://") || urlValue.startsWith("s3://");

  return (
    <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink">{label}</p>
          <p className="text-[11px] text-ink-muted">{hint}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <label
            htmlFor={inputId}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-accent/50 hover:text-accent ${
              uploading || disabled ? "pointer-events-none opacity-60" : ""
            }`}
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-accent" />
            )}
            {uploading
              ? "Uploading..."
              : `Upload ${kind === "logo" ? "Logo" : "Banner"}`}
          </label>
          <input
            id={inputId}
            type="file"
            accept={ORG_IMAGE_ACCEPT}
            disabled={uploading || disabled}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onSelectFile(file);
            }}
            className="sr-only"
          />
          {hasAsset && (
            <button
              type="button"
              disabled={uploading || disabled}
              onClick={onClear}
              aria-label={`Remove organization ${kind}`}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-[11px] font-medium text-rose-500 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" />
              Remove
            </button>
          )}
        </div>
      </div>

      {selectedFileName && (
        <p className="truncate font-mono text-[11px] text-accent">
          Selected file: {selectedFileName}
        </p>
      )}

      <div>
        <input
          value={isStoredInternal ? "" : urlValue}
          disabled={uploading || disabled}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder={
            isStoredInternal
              ? "Uploaded image stored securely — or paste replacement https:// URL"
              : "Or paste an image URL (https://...)"
          }
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-ink dark:border-slate-700 dark:bg-slate-950"
        />
      </div>
    </div>
  );
}

interface OrgBrandingFieldsProps {
  organizationName: string;
  logoInputUrl: string;
  bannerInputUrl: string;
  logoPreviewUrl: string | null;
  bannerPreviewUrl: string | null;
  selectedLogoFile?: File | null;
  selectedBannerFile?: File | null;
  uploadingLogo?: boolean;
  uploadingBanner?: boolean;
  disabled?: boolean;
  onLogoUrlChange: (url: string) => void;
  onBannerUrlChange: (url: string) => void;
  onSelectLogoFile: (file: File) => void;
  onSelectBannerFile: (file: File) => void;
  onClearLogo: () => void;
  onClearBanner: () => void;
}

/**
 * Shared live branding preview + upload/URL fields for organization logo and banner.
 */
export function OrgBrandingFields({
  organizationName,
  logoInputUrl,
  bannerInputUrl,
  logoPreviewUrl,
  bannerPreviewUrl,
  selectedLogoFile = null,
  selectedBannerFile = null,
  uploadingLogo = false,
  uploadingBanner = false,
  disabled = false,
  onLogoUrlChange,
  onBannerUrlChange,
  onSelectLogoFile,
  onSelectBannerFile,
  onClearLogo,
  onClearBanner,
}: OrgBrandingFieldsProps) {
  const [localLogoPreview, setLocalLogoPreview] = useState<{
    file: File;
    url: string;
  } | null>(null);
  const [localBannerPreview, setLocalBannerPreview] = useState<{
    file: File;
    url: string;
  } | null>(null);

  useEffect(() => {
    const url = localLogoPreview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [localLogoPreview?.url]);

  useEffect(() => {
    const url = localBannerPreview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [localBannerPreview?.url]);

  const effectiveLogoPreview =
    (selectedLogoFile && localLogoPreview?.file === selectedLogoFile
      ? localLogoPreview.url
      : null) || logoPreviewUrl;
  const effectiveBannerPreview =
    (selectedBannerFile && localBannerPreview?.file === selectedBannerFile
      ? localBannerPreview.url
      : null) || bannerPreviewUrl;

  return (
    <div className="space-y-4">
      {/* Live Organization Identity Card Preview */}
      <div className="overflow-hidden rounded-2xl border border-line bg-bg-elev shadow-sm">
        <OrgBanner
          bannerUrl={effectiveBannerPreview}
          organizationName={organizationName || "Organization"}
          className="h-24 sm:h-28"
        />
        <div className="flex items-end gap-3 px-4 pb-3.5 pt-2">
          <OrgLogo
            name={organizationName || "Organization"}
            logoUrl={effectiveLogoPreview}
            size="md"
            className="relative z-10 -mt-8 h-12 w-12 border-2 border-bg-elev shadow-md"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">
              {organizationName.trim() || "Your College / Organization"}
            </p>
            <p className="text-[11px] text-ink-muted">
              Live logo &amp; banner preview across Dashboard &amp; Invites
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <BrandingAssetSlot
          kind="logo"
          label="Organization Logo"
          hint="Square PNG, JPG, WEBP, or GIF (recommended 256×256+)"
          urlValue={logoInputUrl}
          hasAsset={Boolean(logoPreviewUrl || selectedLogoFile)}
          uploading={uploadingLogo}
          disabled={disabled}
          selectedFileName={selectedLogoFile?.name ?? null}
          onUrlChange={onLogoUrlChange}
          onSelectFile={(file) => {
            setLocalLogoPreview({ file, url: URL.createObjectURL(file) });
            onSelectLogoFile(file);
          }}
          onClear={() => {
            setLocalLogoPreview(null);
            onClearLogo();
          }}
        />

        <BrandingAssetSlot
          kind="banner"
          label="Organization Banner"
          hint="Wide cover PNG, JPG, WEBP, or GIF (recommended 1200×360)"
          urlValue={bannerInputUrl}
          hasAsset={Boolean(bannerPreviewUrl || selectedBannerFile)}
          uploading={uploadingBanner}
          disabled={disabled}
          selectedFileName={selectedBannerFile?.name ?? null}
          onUrlChange={onBannerUrlChange}
          onSelectFile={(file) => {
            setLocalBannerPreview({ file, url: URL.createObjectURL(file) });
            onSelectBannerFile(file);
          }}
          onClear={() => {
            setLocalBannerPreview(null);
            onClearBanner();
          }}
        />
      </div>
    </div>
  );
}
