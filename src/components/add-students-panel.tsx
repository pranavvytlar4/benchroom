"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Loader2,
  MailPlus,
  Trash2,
  UserCheck,
} from "lucide-react";
import { AcademicScopeSelectors } from "@/components/academic-scope-selectors";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import {
  getDepartmentOptions,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";

interface PendingSectionInvite {
  id: string;
  email: string;
  status: string;
  roleName: string;
}

interface EnrolledSectionStudent {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  rollNumber: string | null;
  roleName: string;
}

interface SectionRosterResponse {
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

interface AddStudentsPanelProps {
  organizationId: string;
  sections: ReadonlyArray<SectionHierarchyOption>;
  defaultSectionId?: string;
  onChanged?: () => void;
}

async function fetchSectionRoster(
  organizationId: string,
  sectionId: string
): Promise<
  { ok: true; data: SectionRosterResponse } | { ok: false; error: string }
> {
  try {
    const res = await fetch(
      `/api/org/${organizationId}/sections/${sectionId}/students`
    );
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: json.error ?? "Unable to load students for selected section.",
      };
    }
    return { ok: true, data: json as SectionRosterResponse };
  } catch {
    return { ok: false, error: "Network error while loading section students." };
  }
}

export function AddStudentsPanel({
  organizationId,
  sections,
  defaultSectionId,
  onChanged,
}: AddStudentsPanelProps) {
  const router = useRouter();
  const dialog = useStudioDialog();

  const deptOptions = getDepartmentOptions(sections);
  const initialSection = defaultSectionId
    ? sections.find((s) => s.id === defaultSectionId)
    : undefined;

  const [targetScope, setTargetScope] = useState<AcademicScopeSelection>({
    departmentId:
      initialSection?.departmentId ??
      (deptOptions.length === 1 ? deptOptions[0].id : ""),
    batchId: initialSection?.batchId ?? "",
    yearId: initialSection?.yearId ?? "",
    sectionId: initialSection?.id ?? "",
  });

  const [rawEmails, setRawEmails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [roster, setRoster] = useState<SectionRosterResponse | null>(null);
  const [loadingRoster, setLoadingRoster] = useState(Boolean(initialSection?.id));
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<AddResultSummary | null>(null);

  const selectedSectionId = targetScope.sectionId;

  async function refreshRoster(secId: string) {
    if (!secId) {
      setRoster(null);
      setLoadingRoster(false);
      return;
    }
    setLoadingRoster(true);
    setError(null);
    const result = await fetchSectionRoster(organizationId, secId);
    if (result.ok) {
      setRoster(result.data);
    } else {
      setError(result.error);
    }
    setLoadingRoster(false);
  }

  useEffect(() => {
    if (!selectedSectionId) return;
    let cancelled = false;
    void fetchSectionRoster(organizationId, selectedSectionId).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setRoster(result.data);
      } else {
        setError(result.error);
      }
      setLoadingRoster(false);
    });
    return () => {
      cancelled = true;
    };
  }, [organizationId, selectedSectionId]);

  async function handleAddStudents(e: React.FormEvent) {
    e.preventDefault();
    if (
      !targetScope.departmentId ||
      !targetScope.batchId ||
      !targetScope.yearId ||
      !targetScope.sectionId
    ) {
      setError(
        "Please select Department, Batch, Year, and Section before adding students."
      );
      return;
    }
    if (!rawEmails.trim()) return;

    setSubmitting(true);
    setError(null);
    setSummary(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/sections/${targetScope.sectionId}/students`,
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
      await refreshRoster(targetScope.sectionId);
      onChanged?.();
      router.refresh();
    } catch {
      setError("Network error while adding student emails.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveInvite(invite: PendingSectionInvite) {
    if (!selectedSectionId) return;
    setRemovingKey(invite.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/sections/${selectedSectionId}/students`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inviteId: invite.id }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Unable to cancel allowlist invite.");
        return;
      }
      await refreshRoster(selectedSectionId);
      onChanged?.();
      router.refresh();
    } finally {
      setRemovingKey(null);
    }
  }

  async function handleRemoveStudent(st: EnrolledSectionStudent) {
    if (!selectedSectionId) return;
    const confirmed = await dialog.confirm({
      title: `Remove ${st.email} from this section?`,
      description:
        "If they belong to no other sections, they will lose section access until added again.",
      confirmLabel: "Remove Student",
      danger: true,
    });
    if (!confirmed) return;

    setRemovingKey(st.membershipId);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/sections/${selectedSectionId}/students`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ membershipId: st.membershipId }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Unable to remove student.");
        return;
      }
      await refreshRoster(selectedSectionId);
      onChanged?.();
      router.refresh();
    } finally {
      setRemovingKey(null);
    }
  }

  return (
    <div className="space-y-5">
      <SpotlightCard className="p-5 sm:p-6">
        <form onSubmit={handleAddStudents} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-accent">
                <MailPlus className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Add Students by Department, Batch, Year &amp; Section
                </h2>
                <p className="text-xs text-ink-muted">
                  Each student only sees the exact section(s) you assign here.
                </p>
              </div>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
              {error}
            </p>
          )}

          {summary && (
            <div
              className={`space-y-1 rounded-xl border px-4 py-3 text-xs ${
                summary.enrolledImmediately.length === 0 &&
                summary.pendingEmails.length === 0 &&
                summary.alreadyInSection.length === 0 &&
                summary.skippedDomain.length > 0
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200"
              }`}
            >
              {summary.enrolledImmediately.length > 0 && (
                <p>
                  <strong>Enrolled immediately ({summary.enrolledImmediately.length}):</strong>{" "}
                  {summary.enrolledImmediately.join(", ")}
                </p>
              )}
              {summary.pendingEmails.length > 0 && (
                <p>
                  <strong>Allowlisted ({summary.pendingEmails.length}):</strong>{" "}
                  {summary.pendingEmails.join(", ")}
                </p>
              )}
              {summary.alreadyInSection.length > 0 && (
                <p className="text-ink-muted">
                  Already in section: {summary.alreadyInSection.join(", ")}
                </p>
              )}
              {summary.skippedDomain.length > 0 && (
                <p className="font-medium text-amber-600 dark:text-amber-300">
                  Disallowed domain
                  {summary.allowedEmailDomains && summary.allowedEmailDomains.length > 0
                    ? ` (allowed: ${summary.allowedEmailDomains.join(", ")})`
                    : ""}
                  : {summary.skippedDomain.join(", ")}
                </p>
              )}
              {summary.skippedStaff.length > 0 && (
                <p className="text-amber-500">
                  Existing faculty/staff skipped: {summary.skippedStaff.join(", ")}
                </p>
              )}
              {summary.invalidEntries.length > 0 && (
                <p className="text-rose-400">
                  Invalid emails ignored: {summary.invalidEntries.join(", ")}
                </p>
              )}
            </div>
          )}

          <AcademicScopeSelectors
            mode="form"
            includeDepartment
            required
            sections={sections}
            value={targetScope}
            onChange={(next) => {
              setTargetScope(next);
              setSummary(null);
              if (next.sectionId !== targetScope.sectionId) {
                setError(null);
                setRoster(null);
                setLoadingRoster(Boolean(next.sectionId));
              }
            }}
            disabled={submitting}
          />

          <div>
            <label className="block text-xs font-medium text-ink-muted">
              Student Email(s) for selected section — comma, space, or newline separated *
            </label>
            <textarea
              rows={3}
              required
              value={rawEmails}
              onChange={(e) => setRawEmails(e.target.value)}
              placeholder={"22cse01@college.edu, 22cse02@college.edu\n22cse03@college.edu"}
              className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={
                submitting || !targetScope.sectionId || !rawEmails.trim()
              }
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Add Students to Section</span>
            </button>
          </div>
        </form>
      </SpotlightCard>

      {selectedSectionId && (
        <SpotlightCard className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Students in{" "}
                {roster?.section.pathLabel ??
                  sections.find((s) => s.id === selectedSectionId)?.label ??
                  "Selected Section"}
              </h3>
              <p className="text-xs text-ink-muted">
                Switch Department, Batch, Year, or Section above to manage a different cohort.
              </p>
            </div>
          </div>

          {loadingRoster ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              <span>Loading students for selected section...</span>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-line bg-bg/50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                    Allowlisted ({roster?.pendingInvites.length ?? 0})
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted">
                    Waiting signup
                  </span>
                </div>
                {!roster || roster.pendingInvites.length === 0 ? (
                  <p className="py-4 text-center text-xs text-ink-muted">
                    No pending student emails.
                  </p>
                ) : (
                  <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {roster.pendingInvites.map((inv) => (
                      <li
                        key={inv.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg-subtle/60 px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-mono text-[11px] text-ink">
                          {inv.email}
                        </span>
                        <button
                          type="button"
                          disabled={removingKey === inv.id}
                          onClick={() => void handleRemoveInvite(inv)}
                          className="shrink-0 rounded p-1 text-ink-muted hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-40"
                          title="Remove from allowlist"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-line bg-bg/50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Active Students ({roster?.students.length ?? 0})
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted">
                    Section only
                  </span>
                </div>
                {!roster || roster.students.length === 0 ? (
                  <p className="py-4 text-center text-xs text-ink-muted">
                    No students enrolled in this section yet.
                  </p>
                ) : (
                  <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {roster.students.map((st) => (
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
                            {st.rollNumber && (
                              <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] text-accent">
                                {st.rollNumber}
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-[10px] text-ink-muted">
                            {st.email}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={removingKey === st.membershipId}
                          onClick={() => void handleRemoveStudent(st)}
                          className="shrink-0 rounded p-1 text-ink-muted hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-40"
                          title="Remove from section"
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
        </SpotlightCard>
      )}
    </div>
  );
}
