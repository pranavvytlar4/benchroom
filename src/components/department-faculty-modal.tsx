"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Loader2,
  MailPlus,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { StudioSelect } from "@/components/ui/studio-select";
import { useStudioDialog } from "@/components/ui/studio-dialog";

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
  roleName: string;
  scopeType: string;
  createdAt: string;
}

interface DepartmentFacultyResponse {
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
  skippedProtected: string[];
  emailDelivery?: {
    sentCount: number;
    previewCount: number;
    failedCount: number;
    provider: "resend" | "smtp" | "dev-preview";
    firstError?: string;
  };
}

interface DepartmentFacultyModalProps {
  organizationId: string;
  departmentId: string;
  departmentLabel: string;
  onClose: () => void;
  onChanged?: () => void;
}

export function DepartmentFacultyModal({
  organizationId,
  departmentId,
  departmentLabel,
  onClose,
  onChanged,
}: DepartmentFacultyModalProps) {
  const dialog = useStudioDialog();
  const [data, setData] = useState<DepartmentFacultyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [rawEmails, setRawEmails] = useState("");
  const [roleName, setRoleName] = useState<
    "Faculty" | "HOD" | "Class Teacher / Coordinator"
  >("Faculty");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<AddFacultySummary | null>(null);

  const refreshDepartmentFaculty = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/org/${organizationId}/departments/${departmentId}/faculty`
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to load department faculty.");
        return;
      }
      setData(json as DepartmentFacultyResponse);
    } catch {
      setError("Network error while loading department faculty.");
    } finally {
      setLoading(false);
    }
  }, [organizationId, departmentId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/org/${organizationId}/departments/${departmentId}/faculty`)
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error ?? "Failed to load department faculty.");
          return;
        }
        setData(json as DepartmentFacultyResponse);
      })
      .catch(() => {
        if (active) {
          setError("Network error while loading department faculty.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [organizationId, departmentId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleAddFaculty(e: React.FormEvent) {
    e.preventDefault();
    if (!rawEmails.trim()) return;

    setSubmitting(true);
    setError(null);
    setSummary(null);

    try {
      const res = await fetch(
        `/api/org/${organizationId}/departments/${departmentId}/faculty`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawEmails, roleName }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Unable to add faculty emails.");
        return;
      }

      setSummary(json.summary as AddFacultySummary);
      setRawEmails("");
      await refreshDepartmentFaculty();
      onChanged?.();
    } catch {
      setError("Network error while adding faculty emails.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveInvite(invite: PendingDepartmentInvite) {
    setRemovingKey(invite.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/departments/${departmentId}/faculty`,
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
      await refreshDepartmentFaculty();
      onChanged?.();
    } catch {
      setError("Network error while removing invite.");
    } finally {
      setRemovingKey(null);
    }
  }

  async function handleRemoveFaculty(member: EnrolledDepartmentFaculty) {
    const confirmed = await dialog.confirm({
      title: `Remove ${member.email} from ${departmentLabel}?`,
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
        `/api/org/${organizationId}/departments/${departmentId}/faculty`,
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
      await refreshDepartmentFaculty();
      onChanged?.();
    } catch {
      setError("Network error while removing faculty member.");
    } finally {
      setRemovingKey(null);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Manage department faculty"
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 6 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-bg-elev text-ink shadow-[0_24px_70px_-14px_rgba(0,0,0,0.85)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-accent">
              <MailPlus className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Department Faculty Assignment
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                {data?.department.pathLabel ?? departmentLabel} — faculty added here see only this department
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {summary && (
            <div className="space-y-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
              {summary.addedImmediately.length > 0 && (
                <p>
                  <strong>Assigned immediately ({summary.addedImmediately.length}):</strong>{" "}
                  {summary.addedImmediately.join(", ")}
                </p>
              )}
              {summary.pendingEmails.length > 0 && (
                <p>
                  <strong>Invited ({summary.pendingEmails.length}):</strong>{" "}
                  {summary.pendingEmails.join(", ")} (scoped strictly to this department upon sign-in)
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
                <p className="text-amber-700 dark:text-amber-300">
                  Disallowed email domain: {summary.skippedDomain.join(", ")}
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

          <form onSubmit={handleAddFaculty} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-ink-muted">
                Add Faculty Email(s) — single or comma / newline separated
              </label>
              <StudioSelect
                aria-label="Select department role"
                value={roleName}
                onChange={(e) =>
                  setRoleName(
                    e.target.value as
                      | "Faculty"
                      | "HOD"
                      | "Class Teacher / Coordinator"
                  )
                }
                className="text-xs"
              >
                <option value="Faculty">Role: Faculty</option>
                <option value="HOD">Role: HOD</option>
                <option value="Class Teacher / Coordinator">
                  Role: Coordinator
                </option>
              </StudioSelect>
            </div>
            <textarea
              rows={3}
              required
              value={rawEmails}
              onChange={(e) => setRawEmails(e.target.value)}
              placeholder={"prof.sharma@college.edu\ndr.patel@college.edu"}
              className="w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none"
            />
            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={submitting || !rawEmails.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Assign Faculty to Department</span>
              </button>
            </div>
          </form>

          {loading ? (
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
                    {data.faculty.map((fac) => (
                      <li
                        key={fac.membershipId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg-subtle/60 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                            <span className="truncate font-medium text-ink">
                              {fac.name}
                            </span>
                            <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                              {fac.roleName}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[10px] text-ink-muted">
                            {fac.email} · {fac.scopeType}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={removingKey === fac.membershipId}
                          onClick={() => void handleRemoveFaculty(fac)}
                          title="Remove faculty from department"
                          className="shrink-0 rounded p-1 text-ink-muted transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
