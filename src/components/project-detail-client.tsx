"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Crown,
  ExternalLink,
  MessageSquare,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { StudioSelect } from "@/components/ui/studio-select";
import { ShareButton } from "@/components/share-button";

interface TeamMemberRow {
  id: string;
  userId: string;
  name: string;
  username: string | null;
  rollNumber: string | null;
  role: "LEAD" | "MEMBER";
  status: "INVITED" | "ACCEPTED" | "DECLINED";
}

interface ReviewCommentRow {
  id: string;
  authorName: string;
  authorUsername: string | null;
  body: string;
  reviewAction: string;
  createdAt: string;
}

interface SearchUserCandidate {
  user: {
    id: string;
    name: string;
    username: string | null;
    email?: string | null;
  };
  rollNumber: string | null;
  role: { name: string };
}

interface ProjectDetailClientProps {
  organizationId: string;
  currentUserId: string;
  project: {
    id: string;
    title: string;
    description: string;
    domain: string;
    techStack: string[];
    githubUrl: string;
    demoUrl: string | null;
    reportUrl: string | null;
    pptUrl: string | null;
    status: "IDEA" | "IN_PROGRESS" | "SUBMITTED" | "COMPLETED";
    reviewStatus: string;
    maxTeamSize: number;
    sectionLabel: string;
    mentorName: string | null;
  };
  initialMembers: TeamMemberRow[];
  initialComments: ReviewCommentRow[];
  canReview: boolean;
  canChangeTeamLimit: boolean;
  canDelete?: boolean;
  allowPublicShareLinks: boolean;
  defaultTab?: "overview" | "team";
}

export function ProjectDetailClient({
  organizationId,
  currentUserId,
  project,
  initialMembers,
  initialComments,
  canReview,
  canChangeTeamLimit,
  canDelete = false,
  allowPublicShareLinks,
  defaultTab = "overview",
}: ProjectDetailClientProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [deletingProject, setDeletingProject] = useState(false);
  const [tab, setTab] = useState<"overview" | "team">(defaultTab);
  const [status, setStatus] = useState(project.status);
  const [reviewStatus, setReviewStatus] = useState(project.reviewStatus);
  const [maxTeamSize, setMaxTeamSize] = useState(project.maxTeamSize);
  const [members, setMembers] = useState(initialMembers);
  const [comments, setComments] = useState(initialComments);

  // Team search & invite
  const [searchQuery, setSearchQuery] = useState("");
  const [candidates, setCandidates] = useState<SearchUserCandidate[]>([]);
  const [inviteQuery, setInviteQuery] = useState("");

  // Review comment
  const [commentBody, setCommentBody] = useState("");
  const [reviewAction, setReviewAction] = useState<
    "COMMENT" | "APPROVE" | "REQUEST_CHANGES"
  >("COMMENT");

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const myMember = members.find((m) => m.userId === currentUserId);
  const isAcceptedMember = myMember?.status === "ACCEPTED";
  const isLead = isAcceptedMember && myMember?.role === "LEAD";

  async function handleStatusUpdate(nextStatus: typeof status) {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update status.");
      return;
    }
    setStatus(nextStatus);
    router.refresh();
  }

  async function handleUpdateLimit() {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxTeamSize }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update team size limit.");
      return;
    }
    setMessage(`Max team size set to ${maxTeamSize}.`);
  }

  async function handleSearchUsers(q: string) {
    setSearchQuery(q);
    if (!q.trim()) {
      setCandidates([]);
      return;
    }
    const res = await fetch(
      `/api/org/${organizationId}/users/search?q=${encodeURIComponent(q)}`
    );
    const json = await res.json();
    if (res.ok) {
      setCandidates(json.users ?? []);
    }
  }

  async function handleInvite(payload: { userId?: string; query?: string }) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/projects/${project.id}/team`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to invite teammate.");
      return;
    }
    setInviteQuery("");
    setSearchQuery("");
    setCandidates([]);
    if (
      json.emailDelivery?.ok &&
      json.emailDelivery?.provider !== "dev-preview"
    ) {
      setMessage(
        `Teammate invited and email sent via ${String(json.emailDelivery.provider).toUpperCase()}!`
      );
    } else if (json.emailDelivery && !json.emailDelivery.ok) {
      setMessage(
        `Teammate invited (in-app notification sent, email delivery failed: ${json.emailDelivery.error ?? "check mail config"}).`
      );
    } else {
      setMessage(
        "Teammate invited! Configure SMTP or Resend env vars to also deliver emails."
      );
    }
    router.refresh();
    setMembers((prev) => [
      ...prev.filter((m) => m.id !== json.member.id),
      {
        id: json.member.id,
        userId: json.member.user.id,
        name: json.member.user.name,
        username: json.member.user.username,
        rollNumber: null,
        role: "MEMBER",
        status: "INVITED",
      },
    ]);
  }

  async function handleTeamAction(
    memberId: string,
    action: "ACCEPT" | "DECLINE" | "TRANSFER_LEAD" | "REMOVE" | "LEAVE"
  ) {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}/team/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Action failed.");
      return;
    }

    if (action === "REMOVE" || action === "LEAVE") {
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
    } else if (action === "ACCEPT") {
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, status: "ACCEPTED" } : m))
      );
    } else if (action === "DECLINE") {
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, status: "DECLINED" } : m))
      );
    } else if (action === "TRANSFER_LEAD") {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? { ...m, role: "LEAD" }
            : m.role === "LEAD"
              ? { ...m, role: "MEMBER" }
              : m
        )
      );
    }
    router.refresh();
  }

  async function handlePostReview(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/projects/${project.id}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: commentBody, reviewAction }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to post comment.");
      return;
    }
    setComments((prev) => [
      {
        id: json.comment.id,
        authorName: json.comment.author.name,
        authorUsername: json.comment.author.username,
        body: json.comment.body,
        reviewAction: json.comment.reviewAction,
        createdAt: json.comment.createdAt,
      },
      ...prev,
    ]);
    if (reviewAction === "APPROVE") setReviewStatus("APPROVED");
    if (reviewAction === "REQUEST_CHANGES")
      setReviewStatus("CHANGES_REQUESTED");
    setCommentBody("");
    router.refresh();
  }

  async function handleDeleteProject() {
    const ok = await dialog.confirm({
      title: `Delete "${project.title}"?`,
      description:
        "This removes the project and its team workspace from active projects.",
      confirmLabel: "Delete Project",
      danger: true,
    });
    if (!ok) return;

    setError(null);
    setDeletingProject(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to delete project.");
        return;
      }
      router.push("/projects");
      router.refresh();
    } finally {
      setDeletingProject(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Projects
      </Link>

      {myMember?.status === "INVITED" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-900 dark:bg-indigo-950/50">
          <p className="text-sm font-medium">
            You have been invited to join this project team!
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleTeamAction(myMember.id, "ACCEPT")}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Check className="h-3.5 w-3.5" /> Accept
            </button>
            <button
              type="button"
              onClick={() => void handleTeamAction(myMember.id, "DECLINE")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" /> Decline
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </p>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-start dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
              {status}
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold dark:bg-slate-800">
              Review: {reviewStatus}
            </span>
          </div>
          <h1 className="text-2xl font-bold">{project.title}</h1>
          <p className="text-xs text-slate-500">
            {project.domain} · {project.sectionLabel}
            {project.mentorName ? ` · Mentor: ${project.mentorName}` : ""}
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {project.description}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {project.techStack.map((t) => (
              <span
                key={t}
                className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs dark:bg-slate-800"
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={project.githubUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            GitHub Repo <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <ShareButton
            organizationId={organizationId}
            targetType="PROJECT"
            targetId={project.id}
            permanentPath={`/projects/${project.id}`}
            allowPublicShareLinks={allowPublicShareLinks}
          />
          {canDelete && (
            <button
              type="button"
              disabled={deletingProject}
              onClick={() => void handleDeleteProject()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deletingProject ? "Deleting..." : "Delete"}
            </button>
          )}
        </div>
      </div>

      <div className="flex rounded-xl border border-slate-200 bg-white p-1 w-fit dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
            tab === "overview"
              ? "bg-indigo-600 text-white"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          Overview & Reviews
        </button>
        <button
          type="button"
          onClick={() => setTab("team")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
            tab === "team"
              ? "bg-indigo-600 text-white"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          Team ({members.filter((m) => m.status === "ACCEPTED").length}/
          {maxTeamSize})
        </button>
      </div>

      {tab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Project Details</h2>
            {isAcceptedMember && (
              <div>
                <label className="block text-xs font-medium text-slate-500">
                  Update Project Status
                </label>
                <StudioSelect
                  value={status}
                  onChange={(e) =>
                    void handleStatusUpdate(e.target.value as typeof status)
                  }
                  className="mt-1"
                >
                  <option value="IDEA">Idea</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="COMPLETED">Completed</option>
                </StudioSelect>
              </div>
            )}
            <div className="space-y-2 text-xs">
              <p>
                <span className="font-semibold">Repository:</span>{" "}
                <a
                  href={project.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-600 hover:underline"
                >
                  {project.githubUrl}
                </a>
              </p>
              {project.demoUrl && (
                <p>
                  <span className="font-semibold">Live Demo:</span>{" "}
                  <a
                    href={project.demoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-600 hover:underline"
                  >
                    {project.demoUrl}
                  </a>
                </p>
              )}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-semibold">
                Faculty Mentor Comments & Reviews
              </h2>
            </div>

            <form onSubmit={handlePostReview} className="space-y-2">
              <textarea
                required
                rows={2}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Write feedback or review notes..."
                className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {canReview ? (
                  <StudioSelect
                    value={reviewAction}
                    onChange={(e) =>
                      setReviewAction(
                        e.target.value as
                          | "COMMENT"
                          | "APPROVE"
                          | "REQUEST_CHANGES"
                      )
                    }
                    className="text-xs"
                  >
                    <option value="COMMENT">Comment only</option>
                    <option value="APPROVE">Approve project</option>
                    <option value="REQUEST_CHANGES">Request changes</option>
                  </StudioSelect>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Post
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {comments.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-100 p-3 text-xs dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{c.authorName}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium dark:bg-slate-800">
                      {c.reviewAction}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {c.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {canChangeTeamLimit && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <span className="text-xs font-semibold">
                Faculty / HOD Team Size Limit:
              </span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxTeamSize}
                onChange={(e) => setMaxTeamSize(Number(e.target.value) || 4)}
                className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => void handleUpdateLimit()}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
              >
                Save Limit
              </button>
            </div>
          )}

          {isLead && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold">
                Invite Teammates by Name, Username, Roll Number, or Email
              </h2>
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={(e) => void handleSearchUsers(e.target.value)}
                    placeholder="Search students by name, @username, roll number, or email..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    value={inviteQuery}
                    onChange={(e) => setInviteQuery(e.target.value)}
                    placeholder="Username, roll, or email"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      inviteQuery.trim() &&
                      void handleInvite({ query: inviteQuery.trim() })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Invite
                  </button>
                </div>
              </div>

              {candidates.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {candidates.map((c) => (
                    <div
                      key={c.user.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold">{c.user.name}</span>{" "}
                        <span className="font-mono text-slate-500">
                          @{c.user.username}
                          {c.rollNumber ? ` · ${c.rollNumber}` : ""}
                          {c.user.email ? ` · ${c.user.email}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleInvite({ userId: c.user.id })}
                        className="rounded-lg bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300"
                      >
                        Send Invite
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Team Roster</h2>
            {members.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2.5 text-sm dark:border-slate-800"
              >
                <div>
                  <Link
                    href={m.username ? `/u/${m.username}` : "#"}
                    className="font-semibold hover:text-indigo-600"
                  >
                    {m.name}
                  </Link>
                  <p className="font-mono text-xs text-slate-500">
                    @{m.username ?? "user"}
                    {m.rollNumber ? ` · ${m.rollNumber}` : ""} · {m.role} ·{" "}
                    {m.status}
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  {isLead &&
                    m.userId !== currentUserId &&
                    m.status === "ACCEPTED" && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTeamAction(m.id, "TRANSFER_LEAD")
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-100 dark:border-slate-700"
                      >
                        <Crown className="h-3.5 w-3.5 text-amber-500" /> Make
                        Lead
                      </button>
                    )}
                  {isLead && m.userId !== currentUserId && (
                    <button
                      type="button"
                      onClick={() => void handleTeamAction(m.id, "REMOVE")}
                      className="rounded-lg border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50 dark:border-red-900/50"
                    >
                      Remove
                    </button>
                  )}
                  {m.userId === currentUserId &&
                    m.status === "ACCEPTED" &&
                    m.role !== "LEAD" && (
                      <button
                        type="button"
                        onClick={() => void handleTeamAction(m.id, "LEAVE")}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-red-600"
                      >
                        Leave Team
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
