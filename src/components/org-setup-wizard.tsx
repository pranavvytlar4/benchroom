"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Loader2 } from "lucide-react";
import { OrgBrandingFields } from "@/components/org-branding-fields";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { uploadOrgFile } from "@/lib/client-upload";
import { normalizeOptionalImageUrl } from "@/lib/org-branding";

interface OrgSetupWizardProps {
  backHref?: string;
  backLabel?: string;
}

export function OrgSetupWizard({
  backHref = "/dashboard",
  backLabel = "Back to Dashboard",
}: OrgSetupWizardProps) {
  const router = useRouter();
  const [organizationName, setOrganizationName] = useState("");
  const [allowedEmailDomains, setAllowedEmailDomains] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const normalizedLogoUrl = logoFile
        ? ""
        : normalizeOptionalImageUrl(logoUrl);
      const normalizedBannerUrl = bannerFile
        ? ""
        : normalizeOptionalImageUrl(bannerUrl);

      const res = await fetch("/api/organizations/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationName,
          allowedEmailDomains,
          ...(normalizedLogoUrl ? { logoUrl: normalizedLogoUrl } : {}),
          ...(normalizedBannerUrl ? { bannerUrl: normalizedBannerUrl } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to create organization.");
        return;
      }

      const createdOrgId = json.organization?.id as string | undefined;
      if (createdOrgId && (logoFile || bannerFile)) {
        const brandingPatch: { logoUrl?: string; bannerUrl?: string } = {};
        try {
          if (logoFile) {
            const uploadedLogo = await uploadOrgFile({
              organizationId: createdOrgId,
              contentType: "ORG_LOGO",
              file: logoFile,
              nodeLevel: "ORG",
              nodeId: createdOrgId,
            });
            brandingPatch.logoUrl = uploadedLogo.fileUrl;
          }
          if (bannerFile) {
            const uploadedBanner = await uploadOrgFile({
              organizationId: createdOrgId,
              contentType: "ORG_BANNER",
              file: bannerFile,
              nodeLevel: "ORG",
              nodeId: createdOrgId,
            });
            brandingPatch.bannerUrl = uploadedBanner.fileUrl;
          }
          if (brandingPatch.logoUrl || brandingPatch.bannerUrl) {
            await fetch(`/api/org/${createdOrgId}/settings`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(brandingPatch),
            });
          }
        } catch (uploadErr) {
          setError(
            uploadErr instanceof Error
              ? `Organization created, but branding upload failed: ${uploadErr.message}. You can re-upload in Roles & Settings.`
              : "Organization created, but branding upload failed. You can re-upload in Roles & Settings."
          );
          return;
        }
      }

      router.push("/structure");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
      </Link>

      <SpotlightCard beam className="p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent ring-1 ring-accent/30">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Organization Setup Wizard</h1>
            <p className="text-xs text-slate-500">
              Creates your college organization and seeds all 8 default roles. You
              can build your academic hierarchy anytime in Structure.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {error && (
            <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}

          <div>
            <label className="block text-xs font-medium">
              College / Organization Name *
            </label>
            <input
              required
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              placeholder="e.g. National Engineering College"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium">
              Allowed Email Domains (optional, comma-separated)
            </label>
            <input
              value={allowedEmailDomains}
              onChange={(e) => setAllowedEmailDomains(e.target.value)}
              placeholder="e.g. college.edu"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-xs font-semibold text-ink">
              Logo &amp; Banner (Optional)
            </p>
            <OrgBrandingFields
              organizationName={organizationName}
              logoInputUrl={logoUrl}
              bannerInputUrl={bannerUrl}
              logoPreviewUrl={
                normalizeOptionalImageUrl(logoUrl).startsWith("http")
                  ? normalizeOptionalImageUrl(logoUrl)
                  : null
              }
              bannerPreviewUrl={
                normalizeOptionalImageUrl(bannerUrl).startsWith("http")
                  ? normalizeOptionalImageUrl(bannerUrl)
                  : null
              }
              selectedLogoFile={logoFile}
              selectedBannerFile={bannerFile}
              disabled={submitting}
              onLogoUrlChange={(next) => {
                setLogoFile(null);
                setLogoUrl(next);
              }}
              onBannerUrlChange={(next) => {
                setBannerFile(null);
                setBannerUrl(next);
              }}
              onSelectLogoFile={(file) => setLogoFile(file)}
              onSelectBannerFile={(file) => setBannerFile(file)}
              onClearLogo={() => {
                setLogoFile(null);
                setLogoUrl("");
              }}
              onClearBanner={() => {
                setBannerFile(null);
                setBannerUrl("");
              }}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Organization
          </button>
        </form>
      </SpotlightCard>
    </div>
  );
}
