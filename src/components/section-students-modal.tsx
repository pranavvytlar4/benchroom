"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MailPlus,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useStudioDialog } from "@/components/ui/studio-dialog";

interface PendingSectionInvite {
  id: string;
  email: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  roleName: string;
  joinPath?: string;
}

interface EnrolledSectionStudent {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  username: string | null;
  photoUrl: string | null;
  rollNumber: string | null;
  roleName: string;
  createdAt: string;
}

interface SectionStudentsResponse {
  section: {
    id: string;
    name: string;
    pathLabel: string;
  };
  pendingInvites: PendingSectionInvite[];
  students: EnrolledSectionStudent[];
}

interface AddResultSummary {
  enrolledImmediately: string[];
  pendingEmails: string[];
  alreadyInSection: string[];
  invalidEntries: string[];
  skippedDomain: string[];
  allowedEmailDomains?: string[];
  skippedStaff: string[];
  emailDelivery?: {
    sentCount: number;
    previewCount: number;
    failedCount: number;
    provider: "resend" | "smtp" | "dev-preview";
    firstError?: string;
  };
}

interface SectionStudentsModalProps {
  organizationId: string;
  sectionId: string;
  sectionLabel: string;
  onClose: () => void;
  onChanged?: () => void;
}

export function SectionStudentsModal({
  organizationId,
  sectionId,
  sectionLabel,
  onClose,
  onChanged,
}: SectionStudentsModalProps) {
  const dialog = useStudioDialog();
  const [data, setData] = useState<SectionStudentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [rawEmails, setRawEmails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<AddResultSummary | null>(null);

  const refreshSectionStudents = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/org/${organizationId}/sections/${sectionId}/students`
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to load section student allowlist.");
        return;
      }
      setData(json as SectionStudentsResponse);
    } catch {
      setError("Network error while loading section students.");
    } finally {
      setLoading(false);
    }
  }, [organizationId, sectionId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/org/${organizationId}/sections/${sectionId}/students`)
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error ?? "Failed to load section student allowlist.");
          return;
        }
        setData(json as SectionStudentsResponse);
      })
      .catch(() => {
        if (active) {
          setError("Network error while loading section students.");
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
  }, [organizationId, sectionId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleAddEmails(e: React.FormEvent) {
    e.preventDefault();
    if (!rawEmails.trim()) return;

    setSubmitting(true);
    setError(null);
    setSummary(null);

    try {
      const res = await fetch(
        `/api/org/${organizationId}/sections/${sectionId}/students`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawEmails }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Unable to add student emails.");
        return;
      }

      const nextSummary: AddResultSummary = {
        enrolledImmediately: json.enrolledImmediately ?? [],
        pendingEmails: json.pendingEmails ?? [],
        alreadyInSection: json.alreadyInSection ?? [],
        invalidEntries: json.invalidEntries ?? [],
        skippedDomain: json.skippedDomain ?? [],
        allowedEmailDomains: json.allowedEmailDomains ?? [],
        skippedStaff: json.skippedStaff ?? [],
        emailDelivery: json.emailDelivery,
      };
      setSummary(nextSummary);
      const anyProcessed =
        nextSummary.enrolledImmediately.length > 0 ||
        nextSummary.pendingEmails.length > 0 ||
        nextSummary.alreadyInSection.length > 0;
      if (anyProcessed) {
        setRawEmails("");
      }
      await refreshSectionStudents();
      onChanged?.();
    } catch {
      setError("Network error while adding student emails.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyInviteLink(invite: PendingSectionInvite) {
    if (!invite.joinPath || typeof window === "undefined") return;
    const url = `${window.location.origin}${invite.joinPath}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInviteId(invite.id);
      setTimeout(() => {
        setCopiedInviteId((prev) => (prev === invite.id ? null : prev));
      }, 2000);
    } catch {
      setError("Could not copy invite link. Copy from browser clipboard permissions.");
    }
  }

  async function handleRemoveInvite(invite: PendingSectionInvite) {
    setRemovingKey(invite.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/sections/${sectionId}/students`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inviteId: invite.id }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to remove allowed email.");
        return;
      }
      await refreshSectionStudents();
      onChanged?.();
    } catch {
      setError("Network error while removing email.");
    } finally {
      setRemovingKey(null);
    }
  }

  async function handleRemoveStudent(student: EnrolledSectionStudent) {
    const confirmed = await dialog.confirm({
      title: `Remove ${student.email}?`,
      description:
        "This removes the student from this section. If they belong to no other section, they will need a new invite to re-enter.",
      confirmLabel: "Remove Student",
      danger: true,
    });
    if (!confirmed) return;

    setRemovingKey(student.membershipId);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/sections/${sectionId}/students`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ membershipId: student.membershipId }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to remove student.");
        return;
      }
      await refreshSectionStudents();
      onChanged?.();
    } catch {
      setError("Network error while removing student.");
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
        aria-label="Manage section student emails"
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
                Section Student Email Allowlist
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                {data?.section.pathLabel ?? sectionLabel} — only added emails can join this section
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
            <div
              className={`space-y-1.5 rounded-xl border px-4 py-3 text-xs ${
                summary.enrolledImmediately.length === 0 &&
                summary.pendingEmails.length === 0 &&
                summary.alreadyInSection.length === 0 &&
                summary.skippedDomain.length > 0
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
              }`}
            >
              {summary.enrolledImmediately.length > 0 && (
                <p>
                  <strong>Joined immediately ({summary.enrolledImmediately.length}):</strong>{" "}
                  {summary.enrolledImmediately.join(", ")}
                </p>
              )}
              {summary.pendingEmails.length > 0 && (
                <p>
                  <strong>Added to allowlist ({summary.pendingEmails.length}):</strong>{" "}
                  {summary.pendingEmails.join(", ")} (auto-joins on Google login or via Invite Link with password)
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
                  Saved in allowlist without live email ({summary.emailDelivery.previewCount}) — configure SMTP or Resend env vars to send real emails.
                </p>
              )}
              {summary.emailDelivery && summary.emailDelivery.failedCount > 0 && (
                <p className="text-rose-700 dark:text-rose-300">
                  Email delivery failed ({summary.emailDelivery.failedCount}):{" "}
                  {summary.emailDelivery.firstError ?? "Check SMTP/Resend settings"}
                </p>
              )}
              {summary.alreadyInSection.length > 0 && (
                <p className="text-ink-muted">
                  Already in section: {summary.alreadyInSection.join(", ")}
                </p>
              )}
              {summary.skippedDomain.length > 0 && (
                <p className="font-medium text-amber-700 dark:text-amber-300">
                  Disallowed domain
                  {summary.allowedEmailDomains && summary.allowedEmailDomains.length > 0
                    ? ` (allowed: ${summary.allowedEmailDomains.join(", ")})`
                    : ""}
                  : {summary.skippedDomain.join(", ")}
                </p>
              )}
              {summary.skippedStaff.length > 0 && (
                <p className="text-amber-700 dark:text-amber-300">
                  Existing non-student staff unchanged: {summary.skippedStaff.join(", ")}
                </p>
              )}
              {summary.invalidEntries.length > 0 && (
                <p className="text-rose-700 dark:text-rose-300">
                  Invalid emails ignored: {summary.invalidEntries.join(", ")}
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleAddEmails} className="space-y-3">
            <label className="block text-xs font-medium text-ink-muted">
              Add Student Email(s) — single or comma / newline separated
            </label>
            <textarea
              rows={3}
              required
              value={rawEmails}
              onChange={(e) => setRawEmails(e.target.value)}
              placeholder={"jaswanthsai057@gmail.com\nstudent2@college.edu"}
              className="w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none"
            />
            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={submitting || !rawEmails.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Allow Student Emails</span>
              </button>
            </div>
          </form>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              <span>Loading section email allowlist...</span>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-line bg-bg/50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                    Allowlisted ({data?.pendingInvites.length ?? 0})
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted">
                    Waiting login
                  </span>
                </div>

                {!data || data.pendingInvites.length === 0 ? (
                  <p className="py-4 text-center text-xs text-ink-muted">
                    No pending student emails.
                  </p>
                ) : (
                  <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {data.pendingInvites.map((inv) => (
                      <li
                        key={inv.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg-subtle/60 px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-mono text-[11px] text-ink">
                          {inv.email}
                          {inv.status === "FAILED" && (
                            <span className="ml-1.5 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-400">
                              Email failed
                            </span>
                          )}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {inv.joinPath && (
                            <button
                              type="button"
                              onClick={() => void handleCopyInviteLink(inv)}
                              title="Copy invite link so student can join & set a password without Gmail"
                              className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[10px] font-medium text-ink-muted transition hover:border-accent/50 hover:text-ink"
                            >
                              {copiedInviteId === inv.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Invite Link
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={removingKey === inv.id}
                            onClick={() => void handleRemoveInvite(inv)}
                            title="Remove from allowlist"
                            className="shrink-0 rounded p-1 text-ink-muted transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2.5 rounded-xl border border-line bg-bg/50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Joined Students ({data?.students.length ?? 0})
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted">
                    Active
                  </span>
                </div>

                {!data || data.students.length === 0 ? (
                  <p className="py-4 text-center text-xs text-ink-muted">
                    No students have joined this section yet.
                  </p>
                ) : (
                  <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {data.students.map((st) => (
                      <li
                        key={st.membershipId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg-subtle/60 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                            <span className="truncate font-medium text-ink">
                              {st.name}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[10px] text-ink-muted">
                            {st.email}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={removingKey === st.membershipId}
                          onClick={() => void handleRemoveStudent(st)}
                          title="Remove student from section"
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
