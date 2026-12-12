"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  FolderGit2,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { ShareButton } from "@/components/share-button";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { StudioSelect } from "@/components/ui/studio-select";

export interface ProjectCardItem {
  id: string;
  title: string;
  description: string;
  domain: string;
  techStack: string[];
  githubUrl: string;
  status: string;
  reviewStatus: string;
  maxTeamSize: number;
  memberCount: number;
  isMyProject: boolean;
  canDelete?: boolean;
  sectionLabel: string;
  subjectName: string | null;
  mentorName: string | null;
}

interface SectionOption {
  id: string;
  label: string;
}

interface SubjectOption {
  id: string;
  name: string;
  sectionId: string;
}

interface MentorOption {
  id: string;
  name: string;
}

interface ProjectsManagerProps {
  organizationId: string;
  initialProjects: ProjectCardItem[];
  sections: SectionOption[];
  subjects: SubjectOption[];
  mentors: MentorOption[];
  defaultSectionId?: string;
  allowPublicShareLinks: boolean;
}

export function ProjectsManager({
  organizationId,
  initialProjects,
  sections,
  subjects,
  mentors,
  defaultSectionId,
  allowPublicShareLinks,
}: ProjectsManagerProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [projects, setProjects] = useState(initialProjects);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [onlyMine, setOnlyMine] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [domain, setDomain] = useState("Web");
  const [techStackRaw, setTechStackRaw] = useState("Next.js, TypeScript, Prisma");
  const [githubUrl, setGithubUrl] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [sectionId, setSectionId] = useState(
    defaultSectionId || sections[0]?.id || ""
  );
  const [subjectId, setSubjectId] = useState("");
  const [mentorId, setMentorId] = useState("");
  const [visibility, setVisibility] = useState<
    "TEAM_ONLY" | "SECTION" | "DEPARTMENT" | "ORGANIZATION"
  >("SECTION");
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (onlyMine && !p.isMyProject) return false;
      if (statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.domain.toLowerCase().includes(q) ||
        p.techStack.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, onlyMine, statusFilter, search]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/org/${organizationId}/projects`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId,
        subjectId: subjectId || null,
        mentorId: mentorId || null,
        title,
        description,
        domain,
        techStack: techStackRaw
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        githubUrl,
        demoUrl,
        visibility,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to create project.");
      return;
    }

    const p = json.project;
    setProjects((prev) => [
      {
        id: p.id,
        title: p.title,
        description: p.description,
        domain: p.domain,
        techStack: p.techStack ?? [],
        githubUrl: p.githubUrl,
        status: p.status,
        reviewStatus: p.reviewStatus,
        maxTeamSize: p.maxTeamSize,
        memberCount: 1,
        isMyProject: true,
        canDelete: true,
        sectionLabel: sections.find((s) => s.id === sectionId)?.label ?? "",
        subjectName: subjects.find((s) => s.id === subjectId)?.name ?? null,
        mentorName: mentors.find((m) => m.id === mentorId)?.name ?? null,
      },
      ...prev,
    ]);

    setTitle("");
    setDescription("");
    setGithubUrl("");
    setDemoUrl("");
    setShowForm(false);
    router.refresh();
  }

  async function handleDeleteProject(proj: ProjectCardItem) {
    const ok = await dialog.confirm({
      title: `Delete "${proj.title}"?`,
      description:
        "This removes the project and its team workspace from active projects.",
      confirmLabel: "Delete Project",
      danger: true,
    });
    if (!ok) return;

    setError(null);
    setDeletingId(proj.id);
    try {
      const res = await fetch(`/api/projects/${proj.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to delete project.");
        return;
      }
      setProjects((prev) => prev.filter((item) => item.id !== proj.id));
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Student Projects & Teams
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Showcase GitHub repositories, build teams by username or roll
            number, and track faculty mentor reviews.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" />
          {showForm ? "Cancel" : "Add Project"}
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold">Start a New Project</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium">Project Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Smart Campus Navigator"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                GitHub Repository URL *
              </label>
              <input
                required
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/team/project-repo"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">Description *</label>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">Domain *</label>
              <input
                required
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="Web, AI, IoT, Mobile"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Tech Stack (comma-separated)
              </label>
              <input
                value={techStackRaw}
                onChange={(e) => setTechStackRaw(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Demo Link (Optional)
              </label>
              <input
                type="url"
                value={demoUrl}
                onChange={(e) => setDemoUrl(e.target.value)}
                placeholder="https://demo.vercel.app"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium">Section *</label>
              <StudioSelect
                required
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className="mt-1 w-full text-xs"
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </StudioSelect>
            </div>
            <div>
              <label className="block text-xs font-medium">
                Subject (Optional)
              </label>
              <StudioSelect
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="mt-1 w-full text-xs"
              >
                <option value="">None</option>
                {subjects
                  .filter((s) => !sectionId || s.sectionId === sectionId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </StudioSelect>
            </div>
            <div>
              <label className="block text-xs font-medium">
                Faculty Mentor
              </label>
              <StudioSelect
                value={mentorId}
                onChange={(e) => setMentorId(e.target.value)}
                className="mt-1 w-full text-xs"
              >
                <option value="">Unassigned</option>
                {mentors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </StudioSelect>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <StudioSelect
              value={visibility}
              onChange={(e) =>
                setVisibility(
                  e.target.value as
                    | "TEAM_ONLY"
                    | "SECTION"
                    | "DEPARTMENT"
                    | "ORGANIZATION"
                )
              }
              className="text-xs"
            >
              <option value="SECTION">Visible to Section</option>
              <option value="DEPARTMENT">Visible to Department</option>
              <option value="ORGANIZATION">Visible to Organization</option>
              <option value="TEAM_ONLY">Team only</option>
            </StudioSelect>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Create Project
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setOnlyMine(false)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              !onlyMine
                ? "bg-indigo-600 text-white"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            All Projects
          </button>
          <button
            type="button"
            onClick={() => setOnlyMine(true)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              onlyMine
                ? "bg-indigo-600 text-white"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            My Projects
          </button>
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects, domain, or tech stack..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        <StudioSelect
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs"
        >
          <option value="">All statuses</option>
          <option value="IDEA">Idea</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="COMPLETED">Completed</option>
        </StudioSelect>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {filtered.map((proj) => (
          <div
            key={proj.id}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <Link
                  href={`/projects/${proj.id}`}
                  className="flex items-center gap-2 text-base font-bold hover:text-indigo-600"
                >
                  <FolderGit2 className="h-4 w-4 text-violet-600" />
                  <span>{proj.title}</span>
                </Link>
                <span className="rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                  {proj.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {proj.domain} · {proj.sectionLabel}
                {proj.mentorName ? ` · Mentor: ${proj.mentorName}` : ""}
              </p>
              <p className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                {proj.description}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {proj.techStack.map((tech) => (
                  <span
                    key={tech}
                    className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] dark:bg-slate-800"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex items-center gap-3 text-xs">
                <a
                  href={proj.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-indigo-600 dark:text-slate-300"
                >
                  GitHub <ExternalLink className="h-3 w-3" />
                </a>
                <Link
                  href={`/projects/${proj.id}/team`}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-indigo-600"
                >
                  <Users className="h-3.5 w-3.5" />
                  {proj.memberCount}/{proj.maxTeamSize}
                </Link>
              </div>
              <div className="flex items-center gap-2">
                <ShareButton
                  organizationId={organizationId}
                  targetType="PROJECT"
                  targetId={proj.id}
                  permanentPath={`/projects/${proj.id}`}
                  allowPublicShareLinks={allowPublicShareLinks}
                  compact
                />
                {proj.canDelete && (
                  <button
                    type="button"
                    disabled={deletingId === proj.id}
                    onClick={() => void handleDeleteProject(proj)}
                    title="Delete project"
                    aria-label={`Delete ${proj.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-500 transition hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
