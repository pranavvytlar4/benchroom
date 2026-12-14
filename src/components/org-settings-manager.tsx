"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Image as ImageIcon,
  Save,
  Settings,
  Trash2,
} from "lucide-react";
import { OrgBrandingFields } from "@/components/org-branding-fields";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { uploadOrgFile } from "@/lib/client-upload";
import {
  normalizeOptionalImageUrl,
  resolveOrgBrandingDisplayUrl,
} from "@/lib/org-branding";
import type { OrgSettingsShape } from "@/server/active-context";

interface OrgSettingsManagerProps {
  organizationId: string;
  organizationName: string;
  initialLogoUrl?: string;
  initialBannerUrl?: string;
  initialLogoDisplayUrl?: string | null;
  initialBannerDisplayUrl?: string | null;
  initialSettings: OrgSettingsShape;
  canDeleteOrganization?: boolean;
}

export function OrgSettingsManager({
  organizationId,
  organizationName,
  initialLogoUrl = "",
  initialBannerUrl = "",
  initialLogoDisplayUrl = null,
  initialBannerDisplayUrl = null,
  initialSettings,
  canDeleteOrganization = false,
}: OrgSettingsManagerProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [orgName, setOrgName] = useState(organizationName);
  const [savedOrgName, setSavedOrgName] = useState(organizationName);
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [bannerUrl, setBannerUrl] = useState(initialBannerUrl);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(
    initialLogoDisplayUrl
  );
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(
    initialBannerDisplayUrl
  );
  const [uploadingAsset, setUploadingAsset] = useState<
    "logo" | "banner" | null
  >(null);
  const [savingBranding, setSavingBranding] = useState(false);
  const [deletingOrg, setDeletingOrg] = useState(false);
  const [settings, setSettings] = useState(initialSettings);
  const [domainsText, setDomainsText] = useState(
    initialSettings.allowedEmailDomains.join(", ")
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function persistBrandingPatch(payload: {
    logoUrl?: string | null;
    bannerUrl?: string | null;
  }) {
    const res = await fetch(`/api/org/${organizationId}/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || "Unable to save organization branding.");
    }
    const nextLogoRaw = json.organization?.logoUrl ?? "";
    const nextBannerRaw = json.organization?.bannerUrl ?? "";
    setLogoUrl(nextLogoRaw);
    setBannerUrl(nextBannerRaw);
    setLogoPreviewUrl(
      json.organization?.logoDisplayUrl ??
        resolveOrgBrandingDisplayUrl(organizationId, nextLogoRaw, "logo")
    );
    setBannerPreviewUrl(
      json.organization?.bannerDisplayUrl ??
        resolveOrgBrandingDisplayUrl(organizationId, nextBannerRaw, "banner")
    );
  }

  async function handleUploadBrandingFile(
    kind: "logo" | "banner",
    file: File
  ) {
    setError(null);
    setMessage(null);
    setUploadingAsset(kind);
    try {
      const uploaded = await uploadOrgFile({
        organizationId,
        contentType: kind === "logo" ? "ORG_LOGO" : "ORG_BANNER",
        file,
        nodeLevel: "ORG",
        nodeId: organizationId,
      });
      await persistBrandingPatch(
        kind === "logo"
          ? { logoUrl: uploaded.fileUrl }
          : { bannerUrl: uploaded.fileUrl }
      );
      setMessage(
        kind === "logo"
          ? "Organization logo uploaded and saved."
          : "Organization banner uploaded and saved."
      );
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload branding asset."
      );
    } finally {
      setUploadingAsset(null);
    }
  }

  async function handleClearBranding(kind: "logo" | "banner") {
    setError(null);
    setMessage(null);
    setSavingBranding(true);
    try {
      await persistBrandingPatch(
        kind === "logo" ? { logoUrl: null } : { bannerUrl: null }
      );
      setMessage(
        kind === "logo"
          ? "Organization logo removed."
          : "Organization banner removed."
      );
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to remove asset."
      );
    } finally {
      setSavingBranding(false);
    }
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSavingBranding(true);
    try {
      await persistBrandingPatch({
        logoUrl: normalizeOptionalImageUrl(logoUrl) || null,
        bannerUrl: normalizeOptionalImageUrl(bannerUrl) || null,
      });
      setMessage("Organization logo and banner updated.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save branding."
      );
    } finally {
      setSavingBranding(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const allowedEmailDomains = domainsText
      .split(/[,\s]+/)
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);

    const res = await fetch(`/api/org/${organizationId}/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(orgName.trim().length >= 3 ? { name: orgName.trim() } : {}),
        ...settings,
        allowedEmailDomains,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to save settings.");
      return;
    }
    setSettings(json.organization.settings);
    if (json.organization.name) {
      setOrgName(json.organization.name);
      setSavedOrgName(json.organization.name);
    }
    setMessage("Organization security & policy settings saved.");
    router.refresh();
  }

  async function handleDeleteOrganization() {
    const targetName = savedOrgName.trim() || orgName.trim();
    const typed = await dialog.prompt({
      title: `Delete "${targetName}"?`,
      description:
        "This permanently deletes the organization, all regulations, departments, sections, notes, schedules, projects, and memberships.",
      label: `Type "${targetName}" to confirm`,
      placeholder: targetName,
      required: true,
      confirmLabel: "Delete Organization",
    });
    if (!typed) return;
    if (typed.trim() !== targetName) {
      setError("Organization name did not match. Deletion canceled.");
      return;
    }

    setError(null);
    setMessage(null);
    setDeletingOrg(true);
    try {
      const res = await fetch(`/api/org/${organizationId}/settings`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmName: typed.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to delete organization.");
        return;
      }
      window.location.assign(json.nextOrganizationId ? "/dashboard" : "/");
    } finally {
      setDeletingOrg(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Organization Settings
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage organization branding, college profile details, security
          policies, and workspace limits.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </div>
      )}

      <form
        id="organization-branding"
        onSubmit={handleSaveBranding}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5 text-accent" />
            <div>
              <h2 className="text-base font-semibold">
                Organization Branding
              </h2>
              <p className="text-xs text-slate-500">
                Upload or link a college logo and banner displayed on the
                dashboard, sidebar, and invitation pages.
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingBranding || uploadingAsset !== null}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingBranding ? "Saving..." : "Save Branding"}
          </button>
        </div>

        <OrgBrandingFields
          organizationName={orgName || savedOrgName}
          logoInputUrl={logoUrl}
          bannerInputUrl={bannerUrl}
          logoPreviewUrl={logoPreviewUrl}
          bannerPreviewUrl={bannerPreviewUrl}
          uploadingLogo={uploadingAsset === "logo"}
          uploadingBanner={uploadingAsset === "banner"}
          disabled={savingBranding}
          onLogoUrlChange={(next) => {
            setLogoUrl(next);
            const normalized = normalizeOptionalImageUrl(next);
            setLogoPreviewUrl(
              normalized.startsWith("http://") ||
                normalized.startsWith("https://")
                ? normalized
                : null
            );
          }}
          onBannerUrlChange={(next) => {
            setBannerUrl(next);
            const normalized = normalizeOptionalImageUrl(next);
            setBannerPreviewUrl(
              normalized.startsWith("http://") ||
                normalized.startsWith("https://")
                ? normalized
                : null
            );
          }}
          onSelectLogoFile={(file) => void handleUploadBrandingFile("logo", file)}
          onSelectBannerFile={(file) =>
            void handleUploadBrandingFile("banner", file)
          }
          onClearLogo={() => void handleClearBranding("logo")}
          onClearBanner={() => void handleClearBranding("banner")}
        />
      </form>

      <form
        onSubmit={handleSaveSettings}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-indigo-500" />
          <h2 className="text-base font-semibold">
            Organization Security &amp; Limits
          </h2>
        </div>

        <div>
          <label className="block text-xs font-medium">
            Organization / College Name
          </label>
          <input
            minLength={3}
            maxLength={100}
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            placeholder="e.g. CMR Technical Campus"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block text-xs font-medium">
            Allowed Email Domains (comma-separated, blank = any Gmail)
          </label>
          <input
            value={domainsText}
            onChange={(e) => setDomainsText(e.target.value)}
            placeholder="horizon.edu, cs.horizon.edu"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium">
              Default Max Team Size
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={settings.defaultMaxTeamSize}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  defaultMaxTeamSize: Number(e.target.value) || 4,
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">
              Max Upload Limit (MB)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={settings.maxUploadMb}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  maxUploadMb: Number(e.target.value) || 25,
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={settings.inviteOnly}
            onChange={(e) =>
              setSettings((s) => ({ ...s, inviteOnly: e.target.checked }))
            }
            className="rounded border-slate-300"
          />
          Restrict self-signup (require invite link or email invite)
        </label>

        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={settings.allowPublicShareLinks}
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                allowPublicShareLinks: e.target.checked,
              }))
            }
            className="rounded border-slate-300"
          />
          Allow &quot;Anyone with the link&quot; public share links
        </label>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Save className="h-4 w-4" /> Save Settings
        </button>
      </form>

      {canDeleteOrganization && (
        <section className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <h2 className="text-base font-semibold">Danger Zone</h2>
              </div>
              <p className="text-xs text-ink-muted">
                Permanently delete{" "}
                <span className="font-semibold text-ink">
                  {savedOrgName || orgName}
                </span>{" "}
                and all its departments, sections, content, schedules, projects,
                and memberships.
              </p>
            </div>
            <button
              type="button"
              disabled={deletingOrg}
              onClick={() => void handleDeleteOrganization()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deletingOrg ? "Deleting..." : "Delete Organization"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
