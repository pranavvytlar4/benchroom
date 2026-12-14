"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  GripVertical,
  Image as ImageIcon,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { OrgBrandingFields } from "@/components/org-branding-fields";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { StudioSelect } from "@/components/ui/studio-select";
import { uploadOrgFile } from "@/lib/client-upload";
import {
  normalizeOptionalImageUrl,
  resolveOrgBrandingDisplayUrl,
} from "@/lib/org-branding";
import { reorderRoleList } from "@/lib/rbac";
import type { OrgSettingsShape } from "@/server/active-context";

interface RoleRecord {
  id: string;
  name: string;
  description: string | null;
  scopeType: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
  sortOrder?: number;
  isDefault: boolean;
  memberCount: number;
  permissions: string[];
}

interface RolesManagerProps {
  organizationId: string;
  organizationName?: string;
  initialLogoUrl?: string;
  initialBannerUrl?: string;
  initialLogoDisplayUrl?: string | null;
  initialBannerDisplayUrl?: string | null;
  initialRoles: RoleRecord[];
  availablePermissions: readonly string[];
  initialSettings: OrgSettingsShape;
  canDeleteOrganization?: boolean;
  isPlatformOwner?: boolean;
}

export function RolesManager({
  organizationId,
  organizationName = "",
  initialLogoUrl = "",
  initialBannerUrl = "",
  initialLogoDisplayUrl = null,
  initialBannerDisplayUrl = null,
  initialRoles,
  availablePermissions,
  initialSettings,
  canDeleteOrganization = false,
  isPlatformOwner = false,
}: RolesManagerProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [roles, setRoles] = useState(initialRoles);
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
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleScope, setNewRoleScope] =
    useState<RoleRecord["scopeType"]>("SECTION");
  const [newRolePerms, setNewRolePerms] = useState<string[]>([
    "VIEW_CONTENT",
    "UPLOAD_CONTENT",
  ]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [draggedRoleId, setDraggedRoleId] = useState<string | null>(null);
  const [dragOverRoleId, setDragOverRoleId] = useState<string | null>(null);

  const visibleRoles = roles.filter((r) => isPlatformOwner || r.name !== "Owner");
  const ownerRoles = roles.filter((r) => r.name === "Owner");
  const reorderableRoles = roles.filter((r) => r.name !== "Owner");

  async function persistRoleOrder(nextReorderable: RoleRecord[]) {
    const prevRoles = roles;
    setError(null);
    setMessage(null);
    setReordering(true);
    setRoles([...ownerRoles, ...nextReorderable]);

    try {
      const res = await fetch(`/api/org/${organizationId}/roles`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderedRoleIds: nextReorderable.map((r) => r.id),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRoles(prevRoles);
        setError(json.error || "Unable to update role positions.");
        return;
      }
      if (Array.isArray(json.roles)) {
        setRoles(json.roles as RoleRecord[]);
      }
      setMessage("Updated role position order.");
      router.refresh();
    } catch {
      setRoles(prevRoles);
      setError("Network error while saving role positions.");
    } finally {
      setReordering(false);
      setDraggedRoleId(null);
      setDragOverRoleId(null);
    }
  }

  function handleMoveRole(roleId: string, targetPositionIndex: number) {
    if (reordering) return;
    const nextOrder = reorderRoleList(
      reorderableRoles,
      roleId,
      targetPositionIndex
    );
    const unchanged = nextOrder.every(
      (r, idx) => r.id === reorderableRoles[idx]?.id
    );
    if (unchanged) return;
    void persistRoleOrder(nextOrder);
  }

  async function togglePermission(role: RoleRecord, perm: string) {
    setError(null);
    setMessage(null);
    const has = role.permissions.includes(perm);
    const nextPerms = has
      ? role.permissions.filter((p) => p !== perm)
      : [...role.permissions, perm];

    const res = await fetch(`/api/org/${organizationId}/roles/${role.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions: nextPerms }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update permission.");
      return;
    }
    setRoles((prev) =>
      prev.map((r) =>
        r.id === role.id ? { ...r, permissions: json.role.permissions } : r
      )
    );
    setMessage(`Updated permissions for ${role.name}.`);
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/org/${organizationId}/roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newRoleName,
        description: newRoleDesc,
        scopeType: newRoleScope,
        permissions: newRolePerms,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to create custom role.");
      return;
    }
    setRoles((prev) => [...prev, { ...json.role, memberCount: 0 }]);
    setNewRoleName("");
    setNewRoleDesc("");
    setMessage(`Created custom role "${json.role.name}".`);
    router.refresh();
  }

  async function handleDeleteRole(roleId: string) {
    setError(null);
    const res = await fetch(`/api/org/${organizationId}/roles/${roleId}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to delete role.");
      return;
    }
    setRoles((prev) => prev.filter((r) => r.id !== roleId));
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
          Roles, Permissions & Security
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Customize default college roles, create scoped custom roles, and
          configure organization-wide security policies.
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

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold">Permission Matrix</h2>
          </div>
          <span className="text-[11px] text-ink-muted">
            Ordered by position · Use arrows, selector, or drag to edit role order
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 pr-3 font-semibold">Position</th>
                <th className="py-2 pr-4 font-semibold">Role</th>
                <th className="py-2 pr-4 font-semibold">Scope</th>
                {availablePermissions.map((perm) => (
                  <th
                    key={perm}
                    className="px-2 py-2 text-center font-mono text-[10px]"
                  >
                    {perm.replace(/_/g, " ")}
                  </th>
                ))}
                <th className="py-2 pl-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleRoles.map((role) => {
                const isFixedOwner = role.name === "Owner";
                const positionIdx = reorderableRoles.findIndex(
                  (r) => r.id === role.id
                );
                const isDragTarget =
                  !isFixedOwner &&
                  draggedRoleId !== null &&
                  draggedRoleId !== role.id &&
                  dragOverRoleId === role.id;

                return (
                  <tr
                    key={role.id}
                    draggable={!isFixedOwner && !reordering}
                    onDragStart={() => {
                      if (!isFixedOwner) setDraggedRoleId(role.id);
                    }}
                    onDragOver={(e) => {
                      if (!isFixedOwner && draggedRoleId && draggedRoleId !== role.id) {
                        e.preventDefault();
                        setDragOverRoleId(role.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverRoleId === role.id) setDragOverRoleId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!isFixedOwner && draggedRoleId && positionIdx >= 0) {
                        handleMoveRole(draggedRoleId, positionIdx);
                      }
                    }}
                    onDragEnd={() => {
                      setDraggedRoleId(null);
                      setDragOverRoleId(null);
                    }}
                    className={
                      isDragTarget
                        ? "bg-accent/10 ring-1 ring-inset ring-accent/40"
                        : undefined
                    }
                  >
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {isFixedOwner ? (
                        <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-400">
                          0 · Fixed
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <span
                            title="Drag row to reorder"
                            className="cursor-grab text-slate-400 hover:text-slate-600 active:cursor-grabbing dark:hover:text-slate-200"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                          <select
                            aria-label={`Position for ${role.name}`}
                            disabled={reordering}
                            value={positionIdx + 1}
                            onChange={(e) =>
                              handleMoveRole(role.id, Number(e.target.value) - 1)
                            }
                            className="h-7 rounded-md border border-slate-200 bg-white px-1.5 font-mono text-[11px] font-medium text-ink disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
                          >
                            {reorderableRoles.map((_, optIdx) => (
                              <option key={optIdx + 1} value={optIdx + 1}>
                                #{optIdx + 1}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            aria-label={`Move ${role.name} up`}
                            disabled={reordering || positionIdx <= 0}
                            onClick={() => handleMoveRole(role.id, positionIdx - 1)}
                            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${role.name} down`}
                            disabled={
                              reordering ||
                              positionIdx < 0 ||
                              positionIdx >= reorderableRoles.length - 1
                            }
                            onClick={() => handleMoveRole(role.id, positionIdx + 1)}
                            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-medium">
                    {role.name}
                    <span className="ml-1.5 text-[10px] text-slate-400">
                      ({role.memberCount})
                    </span>
                    {role.name === "Owner" && (
                      <span className="ml-1.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">
                        Locked · vytlapranav@gmail.com
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 font-mono text-[11px] text-slate-500">
                    {role.scopeType}
                  </td>
                  {availablePermissions.map((perm) => {
                    const checked = role.permissions.includes(perm);
                    const locked =
                      role.name === "Owner" ||
                      (role.name === "Admin" && perm === "MANAGE_ROLES");
                    return (
                      <td key={perm} className="px-2 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={() => void togglePermission(role, perm)}
                          className="h-4 w-4 rounded border-slate-300 accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                      </td>
                    );
                  })}
                  <td className="py-3 pl-2 text-right">
                    {!role.isDefault && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteRole(role.id)}
                        className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title="Delete custom role"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleCreateRole}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold">Create Custom Role</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium">Role Name *</label>
              <input
                required
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="e.g. Lab Assistant"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Scope</label>
              <StudioSelect
                value={newRoleScope}
                onChange={(e) =>
                  setNewRoleScope(e.target.value as RoleRecord["scopeType"])
                }
                className="mt-1 w-full"
              >
                <option value="ORG">Whole Organization</option>
                <option value="REGULATION">Regulation</option>
                <option value="DEPARTMENT">Department</option>
                <option value="BATCH">Batch</option>
                <option value="YEAR">Year</option>
                <option value="SECTION">Section</option>
              </StudioSelect>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">Description</label>
            <input
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Optional description"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium">Permissions</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {availablePermissions.map((perm) => {
                const active = newRolePerms.includes(perm);
                return (
                  <button
                    key={perm}
                    type="button"
                    onClick={() =>
                      setNewRolePerms((prev) =>
                        active
                          ? prev.filter((p) => p !== perm)
                          : [...prev, perm]
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                      active
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                        : "border-slate-200 text-slate-500 dark:border-slate-700"
                    }`}
                  >
                    {perm}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" /> Create Role
          </button>
        </form>

        <form
          onSubmit={handleSaveSettings}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold">
            Organization Security &amp; Limits
          </h2>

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
      </div>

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
