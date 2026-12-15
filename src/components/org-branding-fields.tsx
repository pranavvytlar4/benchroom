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
  organizationName: string;
  previewUrl: string | null;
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
  organizationName,
  previewUrl,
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
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-bg-subtle/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {kind === "logo" ? (
            <OrgLogo
              name={organizationName || "Organization"}
              logoUrl={previewUrl}
              size="md"
              className="shrink-0"
            />
          ) : (
            <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-line-strong/60 sm:w-28">
              <OrgBanner
                bannerUrl={previewUrl}
                organizationName={organizationName || "Organization"}
                className="h-full border-b-0"
              />
            </div>
          )}

          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink">{label}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
              {hint}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <label
            htmlFor={inputId}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-bg-elev px-3 py-1.5 text-[11px] font-semibold text-ink shadow-xs transition hover:border-accent/50 hover:text-accent ${
              uploading || disabled ? "pointer-events-none opacity-60" : ""
            }`}
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-accent" />
            )}
            {uploading ? "Uploading..." : "Upload"}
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
              title={`Remove ${kind}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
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
              ? "Image uploaded — or paste external https:// URL"
              : "Or paste an image URL (https://...)"
          }
          className="w-full rounded-xl border border-line bg-bg-elev px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none"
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

  const displayOrgName =
    organizationName.trim() || "Your College / Organization";

  return (
    <div className="space-y-4">
      {/* Live Organization Identity Card Preview */}
      <div className="overflow-hidden rounded-2xl border border-line bg-bg-subtle/35">
        <OrgBanner
          bannerUrl={effectiveBannerPreview}
          organizationName={displayOrgName}
          className="h-44 sm:h-56 md:h-64"
        >
          {!effectiveBannerPreview && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
              <span className="rounded-full border border-line bg-bg-elev/75 px-3 py-1 font-mono text-[11px] text-ink-muted backdrop-blur-sm">
                No custom banner set · 1600 × 520 recommended
              </span>
            </div>
          )}
        </OrgBanner>

        <div className="flex items-start gap-4 px-5 pb-4 pt-0">
          <OrgLogo
            name={displayOrgName}
            logoUrl={effectiveLogoPreview}
            size="xl"
            className="relative z-20 -mt-14 border-4 border-bg-elev bg-bg-elev shadow-xl sm:-mt-16"
          />
          <div className="min-w-0 pt-2.5">
            <p className="truncate text-base font-semibold text-ink">
              {displayOrgName}
            </p>
            <p className="text-xs text-ink-muted">
              Live preview across dashboard header, sidebar &amp; invitations
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <BrandingAssetSlot
          kind="logo"
          label="Organization Logo"
          hint="Square PNG, JPG, WEBP, or GIF (256×256+)"
          organizationName={displayOrgName}
          previewUrl={effectiveLogoPreview}
          urlValue={logoInputUrl}
          hasAsset={Boolean(effectiveLogoPreview || selectedLogoFile)}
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
          hint="Wide cover PNG, JPG, WEBP, or GIF (1600×520+)"
          organizationName={displayOrgName}
          previewUrl={effectiveBannerPreview}
          urlValue={bannerInputUrl}
          hasAsset={Boolean(effectiveBannerPreview || selectedBannerFile)}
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
