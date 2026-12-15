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
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { uploadOrgFile } from "@/lib/client-upload";
import {
  normalizeOptionalImageUrl,
  resolveOrgBrandingDisplayUrl,
} from "@/lib/org-branding";
import { normalizeAllowedEmailDomains } from "@/lib/validators";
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
  const [savingSettings, setSavingSettings] = useState(false);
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
    const allowedEmailDomains = normalizeAllowedEmailDomains(domainsText);
    setSavingSettings(true);

    try {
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
      const savedSettings = json.organization.settings as OrgSettingsShape;
      setSettings(savedSettings);
      setDomainsText((savedSettings.allowedEmailDomains ?? []).join(", "));
      if (json.organization.name) {
        setOrgName(json.organization.name);
        setSavedOrgName(json.organization.name);
      }
      setMessage("Organization security & policy settings saved.");
      router.refresh();
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSavingSettings(false);
    }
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Organization Settings
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Manage organization branding, college profile details, security
          policies, and workspace limits.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400">
          {message}
        </div>
      )}

      <SpotlightCard beam className="p-6">
        <form
          id="organization-branding"
          onSubmit={handleSaveBranding}
          className="space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/12 text-accent">
                <ImageIcon className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Organization Branding
                </h2>
                <p className="text-xs text-ink-muted">
                  Upload a logo or banner directly, or paste an image URL below
                  and click Save Branding.
                </p>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingBranding || uploadingAsset !== null}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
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
      </SpotlightCard>

      <SpotlightCard className="p-6">
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-bg-subtle text-accent">
              <Settings className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink">
                Organization Security &amp; Limits
              </h2>
              <p className="text-xs text-ink-muted">
                Configure organization name, allowed email domains, team size,
                and sharing policies.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink">
              Organization / College Name
            </label>
            <input
              minLength={3}
              maxLength={100}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g. CMR Technical Campus"
              className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/70 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink">
              Allowed Email Domains (comma-separated, blank = allow any domain)
            </label>
            <input
              value={domainsText}
              onChange={(e) => setDomainsText(e.target.value)}
              placeholder="cmrtc.ac.in, cs.cmrtc.ac.in"
              className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/70 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
              {normalizeAllowedEmailDomains(domainsText).length > 0 ? (
                <>
                  <span>Enforced domains:</span>
                  {normalizeAllowedEmailDomains(domainsText).map((domain) => (
                    <span
                      key={domain}
                      className="rounded-md border border-accent/30 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-accent"
                    >
                      @{domain}
                    </span>
                  ))}
                </>
              ) : (
                <span>No domain restriction — any valid email domain can be invited or join.</span>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-ink">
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
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/70 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink">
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
                className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/70 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2.5 border-t border-line pt-4">
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                checked={settings.inviteOnly}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, inviteOnly: e.target.checked }))
                }
                className="rounded border-line accent-accent"
              />
              Restrict self-signup (require invite link or email invite)
            </label>

            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                checked={settings.allowPublicShareLinks}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    allowPublicShareLinks: e.target.checked,
                  }))
                }
                className="rounded border-line accent-accent"
              />
              Allow &quot;Anyone with the link&quot; public share links
            </label>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-xs font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />{" "}
            {savingSettings ? "Saving..." : "Save Settings"}
          </button>
        </form>
      </SpotlightCard>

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
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-60"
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
