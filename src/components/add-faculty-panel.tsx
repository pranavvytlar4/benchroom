"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Loader2,
  MailPlus,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StudioSelect } from "@/components/ui/studio-select";
import { useStudioDialog } from "@/components/ui/studio-dialog";

type DepartmentFacultyRoleOption =
  | "Faculty"
  | "HOD"
  | "Class Teacher"
  | "Coordinator";

const DEPARTMENT_FACULTY_ROLES: DepartmentFacultyRoleOption[] = [
  "Faculty",
  "HOD",
  "Class Teacher",
  "Coordinator",
];

const PROTECTED_ORG_ROLES = new Set([
  "Owner",
  "Admin",
  "Director",
  "Dean",
  "Principal / Dean",
]);

export interface DepartmentOptionItem {
  id: string;
  code: string;
  name: string;
  label: string;
}

interface PendingDepartmentInvite {
  id: string;
  email: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  roleName: string;
}

interface EnrolledDepartmentFaculty {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  username: string | null;
  photoUrl: string | null;
  employeeId: string | null;
  roleId?: string;
  roleName: string;
  scopeType: string;
  createdAt: string;
}

interface DepartmentFacultyResponse {
  canManageRoles?: boolean;
  department: {
    id: string;
    code: string;
    name: string;
    pathLabel: string;
  };
  pendingInvites: PendingDepartmentInvite[];
  faculty: EnrolledDepartmentFaculty[];
}

interface AddFacultySummary {
  addedImmediately: string[];
  pendingEmails: string[];
  alreadyInDepartment: string[];
  invalidEntries: string[];
  skippedDomain: string[];
  allowedEmailDomains?: string[];
  skippedProtected: string[];
  emailDelivery?: {
    sentCount: number;
    previewCount: number;
    failedCount: number;
    provider: "resend" | "smtp" | "dev-preview";
    firstError?: string;
  };
}

interface AddFacultyPanelProps {
  organizationId: string;
  departments?: DepartmentOptionItem[];
  defaultDepartmentId?: string;
  lockedDepartmentId?: string;
  variant?: "card" | "modal";
  onChanged?: () => void;
}

async function fetchDepartmentFaculty(
  organizationId: string,
  departmentId: string
): Promise<
  { ok: true; data: DepartmentFacultyResponse } | { ok: false; error: string }
> {
  try {
    const res = await fetch(
      `/api/org/${organizationId}/departments/${departmentId}/faculty`
    );
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: json.error ?? "Failed to load department faculty.",
      };
    }
    return { ok: true, data: json as DepartmentFacultyResponse };
  } catch {
    return {
      ok: false,
      error: "Network error while loading department faculty.",
    };
  }
}

export function AddFacultyPanel({
  organizationId,
  departments = [],
  defaultDepartmentId,
  lockedDepartmentId,
  variant = "card",
  onChanged,
}: AddFacultyPanelProps) {
  const router = useRouter();
  const dialog = useStudioDialog();

  const initialDepartmentId =
    lockedDepartmentId ??
    defaultDepartmentId ??
    (departments.length === 1 ? departments[0].id : "");

  const [selectedDepartmentId, setSelectedDepartmentId] =
    useState(initialDepartmentId);
  const [extraDepartmentIds, setExtraDepartmentIds] = useState<string[]>([]);
  const [data, setData] = useState<DepartmentFacultyResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(initialDepartmentId));
  const [submitting, setSubmitting] = useState(false);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [rawEmails, setRawEmails] = useState("");
  const [roleName, setRoleName] =
    useState<DepartmentFacultyRoleOption>("Faculty");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<AddFacultySummary | null>(null);

  const activeDepartmentId = lockedDepartmentId ?? selectedDepartmentId;
  const canManageRoles = Boolean(data?.canManageRoles);

  async function refreshDepartmentFaculty(deptId: string) {
    if (!deptId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const result = await fetchDepartmentFaculty(organizationId, deptId);
    if (result.ok) {
      setData(result.data);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!activeDepartmentId) return;
    let cancelled = false;
    void fetchDepartmentFaculty(organizationId, activeDepartmentId).then(
      (result) => {
        if (cancelled) return;
        if (result.ok) {
          setData(result.data);
        } else {
          setError(result.error);
        }
        setLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [organizationId, activeDepartmentId]);

  async function handleAddFaculty(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDepartmentId) {
      setError("Please select a Department before adding faculty.");
      return;
    }
    if (!rawEmails.trim()) return;

    setSubmitting(true);
    setError(null);
    setSummary(null);

    try {
      const effectiveRole = canManageRoles ? roleName : "Faculty";
      const res = await fetch(
        `/api/org/${organizationId}/departments/${activeDepartmentId}/faculty`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawEmails,
            roleName: effectiveRole,
            extraDepartmentIds: lockedDepartmentId ? [] : extraDepartmentIds,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Unable to add faculty emails.");
        return;
      }

      const nextSummary = json.summary as AddFacultySummary;
      setSummary(nextSummary);
      const anyProcessed =
        nextSummary.addedImmediately.length > 0 ||
        nextSummary.pendingEmails.length > 0 ||
        nextSummary.alreadyInDepartment.length > 0;
      if (anyProcessed) {
        setRawEmails("");
        setExtraDepartmentIds([]);
      }
      await refreshDepartmentFaculty(activeDepartmentId);
      onChanged?.();
      router.refresh();
    } catch {
      setError("Network error while adding faculty emails.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveInvite(invite: PendingDepartmentInvite) {
    if (!activeDepartmentId) return;
    setRemovingKey(invite.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/departments/${activeDepartmentId}/faculty`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inviteId: invite.id }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to cancel pending invite.");
        return;
      }
      await refreshDepartmentFaculty(activeDepartmentId);
      onChanged?.();
      router.refresh();
    } catch {
      setError("Network error while removing invite.");
    } finally {
      setRemovingKey(null);
    }
  }

  async function handleChangeFacultyRole(
    member: EnrolledDepartmentFaculty,
    nextRoleName: string
  ) {
    if (!activeDepartmentId || nextRoleName === member.roleName) return;
    setUpdatingRoleId(member.membershipId);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/departments/${activeDepartmentId}/faculty`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            membershipId: member.membershipId,
            roleName: nextRoleName,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to update faculty role.");
        return;
      }
      await refreshDepartmentFaculty(activeDepartmentId);
      onChanged?.();
      router.refresh();
    } catch {
      setError("Network error while updating faculty role.");
    } finally {
      setUpdatingRoleId(null);
    }
  }

  async function handleRemoveFaculty(member: EnrolledDepartmentFaculty) {
    if (!activeDepartmentId) return;
    const deptLabel =
      data?.department.pathLabel ??
      departments.find((d) => d.id === activeDepartmentId)?.label ??
      "this department";

    const confirmed = await dialog.confirm({
      title: `Remove ${member.email} from ${deptLabel}?`,
      description:
        "They will no longer see this department unless re-added or assigned elsewhere.",
      confirmLabel: "Remove Faculty",
      danger: true,
    });
    if (!confirmed) return;

    setRemovingKey(member.membershipId);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/departments/${activeDepartmentId}/faculty`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ membershipId: member.membershipId }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to remove faculty member.");
        return;
      }
      await refreshDepartmentFaculty(activeDepartmentId);
      onChanged?.();
      router.refresh();
    } catch {
      setError("Network error while removing faculty member.");
    } finally {
      setRemovingKey(null);
    }
  }

  const content = (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {summary && (
        <div
          className={`space-y-1.5 rounded-xl border px-4 py-3 text-xs ${
            summary.addedImmediately.length === 0 &&
            summary.pendingEmails.length === 0 &&
            summary.alreadyInDepartment.length === 0 &&
            summary.skippedDomain.length > 0
              ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
          }`}
        >
              {summary.addedImmediately.length > 0 && (
                <p>
                  <strong>
                    Assigned / updated immediately ({summary.addedImmediately.length}):
                  </strong>{" "}
                  {summary.addedImmediately.join(", ")} (scoped to selected
                  department with chosen role)
                </p>
              )}
          {summary.pendingEmails.length > 0 && (
            <p>
              <strong>Invited ({summary.pendingEmails.length}):</strong>{" "}
              {summary.pendingEmails.join(", ")} (sees only this department upon sign-in)
            </p>
          )}
          {summary.emailDelivery && summary.emailDelivery.sentCount > 0 && (
            <p>
              <strong>Emails sent ({summary.emailDelivery.sentCount}):</strong>{" "}
              Delivered via {summary.emailDelivery.provider.toUpperCase()}.
            </p>
          )}
          {summary.emailDelivery && summary.emailDelivery.previewCount > 0 && (
            <p className="text-amber-700 dark:text-amber-300">
              Saved department invite ({summary.emailDelivery.previewCount}) — configure SMTP/Resend env vars for live emails.
            </p>
          )}
          {summary.emailDelivery && summary.emailDelivery.failedCount > 0 && (
            <p className="text-rose-700 dark:text-rose-300">
              Email delivery failed ({summary.emailDelivery.failedCount}):{" "}
              {summary.emailDelivery.firstError ?? "Check SMTP/Resend settings"}
            </p>
          )}
          {summary.alreadyInDepartment.length > 0 && (
            <p className="text-ink-muted">
              Already assigned to this department:{" "}
              {summary.alreadyInDepartment.join(", ")}
            </p>
          )}
          {summary.skippedDomain.length > 0 && (
            <p className="font-medium text-amber-700 dark:text-amber-300">
              Disallowed email domain
              {summary.allowedEmailDomains && summary.allowedEmailDomains.length > 0
                ? ` (allowed: ${summary.allowedEmailDomains.join(", ")})`
                : ""}
              : {summary.skippedDomain.join(", ")}
            </p>
          )}
          {summary.skippedProtected.length > 0 && (
            <p className="text-amber-700 dark:text-amber-300">
              Org Owner/Admin accounts unchanged: {summary.skippedProtected.join(", ")}
            </p>
          )}
          {summary.invalidEntries.length > 0 && (
            <p className="text-rose-700 dark:text-rose-300">
              Invalid emails ignored: {summary.invalidEntries.join(", ")}
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleAddFaculty} className="space-y-3.5">
        {!lockedDepartmentId && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-ink-muted">
                Target Department *
              </label>
              <StudioSelect
                aria-label="Target department for faculty"
                required
                value={selectedDepartmentId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedDepartmentId(nextId);
                  setExtraDepartmentIds((prev) =>
                    prev.filter((id) => id !== nextId)
                  );
                  setSummary(null);
                  setError(null);
                  setData(null);
                  setLoading(Boolean(nextId));
                }}
                disabled={submitting || departments.length === 0}
                className="mt-1.5 w-full text-xs"
              >
                {departments.length === 0 ? (
                  <option value="">No departments available</option>
                ) : (
                  <>
                    <option value="">Select a Department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </>
                )}
              </StudioSelect>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">
                Department Role
              </label>
              <StudioSelect
                aria-label="Select department role"
                value={canManageRoles ? roleName : "Faculty"}
                onChange={(e) =>
                  setRoleName(
                    e.target.value as
                      | "Faculty"
                      | "HOD"
                      | "Class Teacher"
                      | "Coordinator"
                  )
                }
                disabled={submitting || !activeDepartmentId}
                className="mt-1.5 w-full text-xs"
              >
                <option value="Faculty">Role: Faculty</option>
                {canManageRoles && <option value="HOD">Role: HOD</option>}
                {canManageRoles && (
                  <>
                    <option value="Class Teacher">Role: Class Teacher</option>
                    <option value="Coordinator">Role: Coordinator</option>
                  </>
                )}
              </StudioSelect>
            </div>
          </div>
        )}

        {lockedDepartmentId && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-ink-muted">
              Add Faculty Email(s) — single or comma / newline separated
            </label>
            <StudioSelect
              aria-label="Select department role"
              value={canManageRoles ? roleName : "Faculty"}
              onChange={(e) =>
                setRoleName(
                  e.target.value as
                    | "Faculty"
                    | "HOD"
                    | "Class Teacher"
                    | "Coordinator"
                )
              }
              disabled={submitting}
              className="text-xs"
            >
              <option value="Faculty">Role: Faculty</option>
              {canManageRoles && <option value="HOD">Role: HOD</option>}
              {canManageRoles && (
                <>
                  <option value="Class Teacher">Role: Class Teacher</option>
                  <option value="Coordinator">Role: Coordinator</option>
                </>
              )}
            </StudioSelect>
          </div>
        )}

        {!lockedDepartmentId &&
          departments.length > 1 &&
          activeDepartmentId && (
            <div className="space-y-1.5 rounded-xl border border-line bg-bg-subtle/50 p-3">
              <p className="text-[11px] font-medium text-ink-muted">
                Also assign more departments (optional — faculty can access all
                selected departments):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {departments
                  .filter((d) => d.id !== activeDepartmentId)
                  .map((d) => {
                    const checked = extraDepartmentIds.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          setExtraDepartmentIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== d.id)
                              : [...prev, d.id]
                          )
                        }
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          checked
                            ? "border-accent bg-accent/15 text-accent"
                            : "border-line bg-bg-elev text-ink-muted hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        {checked ? "✓ " : "+ "}
                        {d.label}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

        <div>
          {!lockedDepartmentId && (
            <label className="mb-1.5 block text-xs font-medium text-ink-muted">
              Faculty Email(s) — comma, space, or newline separated *
            </label>
          )}
          <textarea
            rows={3}
            required
            value={rawEmails}
            onChange={(e) => setRawEmails(e.target.value)}
            placeholder={"prof.sharma@college.edu\ndr.patel@college.edu"}
            className="w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Assigned faculty will see only their assigned department(s).
          </span>
          <button
            type="submit"
            disabled={submitting || !activeDepartmentId || !rawEmails.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Assign Faculty to Department</span>
          </button>
        </div>
      </form>

      {activeDepartmentId && (
        loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            <span>Loading department faculty...</span>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2.5 rounded-xl border border-line bg-bg/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  Pending Invites ({data?.pendingInvites.length ?? 0})
                </span>
                <span className="font-mono text-[10px] text-ink-muted">
                  Department-scoped
                </span>
              </div>

              {!data || data.pendingInvites.length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-muted">
                  No pending faculty invites.
                </p>
              ) : (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {data.pendingInvites.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg-subtle/60 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11px] text-ink">
                          {inv.email}
                        </p>
                        <p className="text-[10px] text-ink-muted">
                          {inv.roleName}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={removingKey === inv.id}
                        onClick={() => void handleRemoveInvite(inv)}
                        title="Cancel invite"
                        className="shrink-0 rounded p-1 text-ink-muted transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2.5 rounded-xl border border-line bg-bg/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Department Faculty ({data?.faculty.length ?? 0})
                </span>
                <span className="font-mono text-[10px] text-ink-muted">
                  Active
                </span>
              </div>

              {!data || data.faculty.length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-muted">
                  No faculty assigned to this department yet.
                </p>
              ) : (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {data.faculty.map((fac) => {
                    const isProtectedOrgRole = PROTECTED_ORG_ROLES.has(
                      fac.roleName
                    );
                    const isKnownDeptRole = DEPARTMENT_FACULTY_ROLES.includes(
                      fac.roleName as DepartmentFacultyRoleOption
                    );
                    return (
                      <li
                        key={fac.membershipId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg-subtle/60 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                            <span className="truncate font-medium text-ink">
                              {fac.name}
                            </span>
                            {canManageRoles && !isProtectedOrgRole ? (
                              <StudioSelect
                                aria-label={`Role for ${fac.name} in this department`}
                                value={fac.roleName}
                                disabled={updatingRoleId === fac.membershipId}
                                onChange={(e) =>
                                  void handleChangeFacultyRole(
                                    fac,
                                    e.target.value
                                  )
                                }
                                className="h-6 rounded-md px-1.5 py-0 text-[10px] font-medium"
                              >
                                {!isKnownDeptRole && (
                                  <option value={fac.roleName}>
                                    {fac.roleName}
                                  </option>
                                )}
                                {DEPARTMENT_FACULTY_ROLES.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </StudioSelect>
                            ) : (
                              <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                                {fac.roleName}
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-[10px] text-ink-muted">
                            {fac.email} · {fac.scopeType}
                          </p>
                        </div>
                        {canManageRoles && (
                          <button
                            type="button"
                            disabled={
                              removingKey === fac.membershipId ||
                              updatingRoleId === fac.membershipId
                            }
                            onClick={() => void handleRemoveFaculty(fac)}
                            title="Remove faculty from department"
                            className="shrink-0 rounded p-1 text-ink-muted transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );

  if (variant === "modal") {
    return content;
  }

  return (
    <SpotlightCard className="p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-accent">
            <MailPlus className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">
              Add Faculty to Department
            </h2>
            <p className="text-xs text-ink-muted">
              Faculty assigned to a department only see batches, sections,
              students, PPTs, projects, and subjects in that department.
            </p>
          </div>
        </div>
      </div>
      {content}
    </SpotlightCard>
  );
}
