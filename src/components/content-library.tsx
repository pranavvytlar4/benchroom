"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, FileText, Loader2, Presentation, Search, Upload } from "lucide-react";
import { ShareButton } from "@/components/share-button";
import { UploadedAt } from "@/components/uploaded-at";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  formatSemesterLabel,
  getDefaultSemesterPair,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";
import { ALLOWED_EXTENSIONS_BY_TYPE } from "@/lib/upload-rules";

export interface ContentCardItem {
  id: string;
  type: "NOTE" | "DOCUMENT" | "PPT";
  title: string;
  description: string | null;
  fileName: string;
  fileSizeBytes: number;
  unitTag: string | null;
  category: string;
  tags: string[];
  version: number;
  downloadCount: number;
  allowDownload: boolean;
  subjectId: string | null;
  subjectName: string | null;
  semesterNumber: number | null;
  semesterLabel: string | null;
  sectionId: string | null;
  sectionLabel: string | null;
  uploaderName: string;
  createdAt: string;
  updatedAt?: string;
}

interface SectionOption {
  id: string;
  label: string;
  yearNumber?: number;
}

interface SubjectOption {
  id: string;
  name: string;
  sectionId: string;
  semesterNumber: number;
}

interface DepartmentTargetOption {
  id: string;
  code: string;
  regulationName: string;
  label: string;
}

interface ContentLibraryProps {
  organizationId: string;
  initialItems: ContentCardItem[];
  sections: SectionOption[];
  departments?: DepartmentTargetOption[];
  subjects: SubjectOption[];
  canUpload: boolean;
  isFaculty?: boolean;
  canPublishOrgWide?: boolean;
  allowPublicShareLinks: boolean;
  maxUploadMb: number;
}

export function ContentLibrary({
  organizationId,
  initialItems,
  sections,
  departments = [],
  subjects,
  canUpload,
  isFaculty = false,
  canPublishOrgWide = false,
  allowPublicShareLinks,
  maxUploadMb,
}: ContentLibraryProps) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [typeTab, setTypeTab] = useState<"ALL" | "NOTE" | "DOCUMENT" | "PPT">("ALL");
  const [semesterFilter, setSemesterFilter] = useState("");
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");

  // Upload form
  const initialSection = sections[0];
  const [initialSem] = getDefaultSemesterPair(initialSection?.yearNumber ?? 1);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadType, setUploadType] = useState<"NOTE" | "DOCUMENT" | "PPT">("NOTE");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const defaultTarget =
    initialSection?.id ??
    (isFaculty && departments[0]
      ? `DEPT:${departments[0].id}`
      : canPublishOrgWide
        ? "ORG"
        : "");
  const [sectionId, setSectionId] = useState(defaultTarget);
  const [uploadSemester, setUploadSemester] = useState(
    initialSection?.id ? String(initialSem) : ""
  );
  const [subjectId, setSubjectId] = useState("");
  const [unitTag, setUnitTag] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [tagsRaw, setTagsRaw] = useState("");
  const [visibility, setVisibility] = useState<"SECTION" | "DEPARTMENT" | "ORGANIZATION">("SECTION");
  const [allowDownload, setAllowDownload] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeTab !== "ALL" && item.type !== typeTab) return false;
      if (semesterFilter && String(item.semesterNumber ?? "") !== semesterFilter) {
        return false;
      }
      if (subjectFilter && item.subjectId !== subjectFilter) return false;
      if (sectionFilter && item.sectionId !== sectionFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description ?? "").toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        (item.unitTag ?? "").toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [items, typeTab, semesterFilter, subjectFilter, sectionFilter, search]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!isFaculty && (!sectionId || sectionId === "ORG" || sectionId.startsWith("DEPT:"))) {
      setError("You must belong to an assigned section before uploading.");
      return;
    }
    if (isFaculty && !sectionId) {
      setError("Select a target department or section before uploading.");
      return;
    }
    if (!file) {
      setError("Please select a file to upload.");
      return;
    }
    const targetNodeLevel =
      sectionId === "ORG"
        ? "ORG"
        : sectionId.startsWith("DEPT:")
          ? "DEPARTMENT"
          : "SECTION";
    const targetNodeId =
      targetNodeLevel === "ORG"
        ? organizationId
        : targetNodeLevel === "DEPARTMENT"
          ? sectionId.slice(5)
          : sectionId;
    const effectiveVisibility =
      !isFaculty || targetNodeLevel === "SECTION"
        ? isFaculty
          ? visibility
          : "SECTION"
        : targetNodeLevel === "DEPARTMENT"
          ? visibility === "ORGANIZATION" && !canPublishOrgWide
            ? "DEPARTMENT"
            : visibility
          : "ORGANIZATION";

    setError(null);
    setUploading(true);

    try {
      const presignRes = await fetch(
        `/api/org/${organizationId}/uploads/presign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contentType: uploadType,
            fileName: file.name,
            mimeType: file.type || "application/octet-stream",
            sizeBytes: file.size,
            nodeLevel: targetNodeLevel,
            nodeId: targetNodeId,
          }),
        }
      );
      const presignJson = await presignRes.json();
      if (!presignRes.ok) {
        setError(presignJson.error || "Upload pre-check failed.");
        return;
      }

      const putRes = await fetch(presignJson.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
      });
      if (!putRes.ok) {
        const errJson = await putRes.json().catch(() => ({}));
        setError(errJson.error || "File upload failed.");
        return;
      }

      const createRes = await fetch(`/api/org/${organizationId}/content`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: uploadType,
          title,
          description,
          fileUrl: presignJson.fileUrl,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          fileSizeBytes: file.size,
          nodeLevel: targetNodeLevel,
          nodeId: targetNodeId,
          semesterNumber: uploadSemester ? Number(uploadSemester) : null,
          subjectId: subjectId || null,
          unitTag,
          category,
          tags: tagsRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          visibility: effectiveVisibility,
          allowDownload,
        }),
      });
      const createJson = await createRes.json();
      if (!createRes.ok) {
        setError(createJson.error || "Unable to save content record.");
        return;
      }

      const created = createJson.item;
      setItems((prev) => [
        {
          id: created.id,
          type: created.type,
          title: created.title,
          description: created.description,
          fileName: created.fileName,
          fileSizeBytes: created.fileSizeBytes,
          unitTag: created.unitTag,
          category: created.category,
          tags: created.tags ?? [],
          version: created.version,
          downloadCount: 0,
          allowDownload: created.allowDownload,
          subjectId: created.subjectId,
          subjectName:
            subjects.find((s) => s.id === created.subjectId)?.name ?? null,
          semesterNumber: created.semesterNumber ?? null,
          semesterLabel: formatSemesterLabel(created.semesterNumber),
          sectionId: created.sectionId,
          sectionLabel:
            sections.find((s) => s.id === created.sectionId)?.label ?? null,
          uploaderName: "You",
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
        ...prev,
      ]);

      setTitle("");
      setDescription("");
      setUnitTag("");
      setTagsRaw("");
      setFile(null);
      setShowUpload(false);
      router.refresh();
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Content Library
          </h1>
          <p className="text-sm text-ink-muted">
            Browse and search notes, documents, and PPTs (max {maxUploadMb} MB per file).
          </p>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-semibold text-accent-ink shadow-[0_8px_22px_-8px_var(--glow)] transition hover:brightness-110"
          >
            <Upload className="h-4 w-4" />
            {showUpload ? "Close Upload" : "Upload Material"}
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-400">
          {error}
        </p>
      )}

      {showUpload && canUpload && (
        <SpotlightCard beam className="p-6 sm:p-7">
          <form onSubmit={handleUpload} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
              <div>
                <h2 className="text-base font-semibold text-ink sm:text-lg">
                  Upload Note, Document, or PPT
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Choose the section, semester, and attach your material below.
                </p>
              </div>
              <span className="rounded-full border border-line bg-bg-subtle px-3 py-1 font-mono text-[11px] font-medium text-ink-muted">
                {uploadType}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Type
                </label>
                <StudioSelect
                  value={uploadType}
                  onChange={(e) =>
                    setUploadType(e.target.value as "NOTE" | "DOCUMENT" | "PPT")
                  }
                  className="mt-1.5 w-full"
                >
                  <option value="NOTE">Notes (PDF, DOCX, MD, Image)</option>
                  <option value="DOCUMENT">Document (PDF, DOCX, XLSX, TXT)</option>
                  <option value="PPT">PPT (PPT, PPTX, PDF)</option>
                </StudioSelect>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink-muted">
                  Title *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Unit 3 Trees and Graphs"
                  className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Section
                </label>
                <StudioSelect
                  value={sectionId}
                  onChange={(e) => {
                    const nextSecId = e.target.value;
                    setSectionId(nextSecId);
                    if (nextSecId.startsWith("DEPT:")) {
                      setSubjectId("");
                      setVisibility("DEPARTMENT");
                      return;
                    }
                    if (nextSecId === "ORG") {
                      setSubjectId("");
                      setVisibility("ORGANIZATION");
                      return;
                    }
                    const sec = sections.find((s) => s.id === nextSecId);
                    if (sec?.yearNumber) {
                      const [first] = getDefaultSemesterPair(sec.yearNumber);
                      setUploadSemester(String(first));
                    }
                  }}
                  className="mt-1.5 w-full text-xs"
                >
                  {canPublishOrgWide && (
                    <option value="ORG">Whole Organization</option>
                  )}
                  {isFaculty &&
                    departments.map((d) => (
                      <option key={d.id} value={`DEPT:${d.id}`}>
                        Department: {d.code} ({d.regulationName})
                      </option>
                    ))}
                  {!isFaculty && sections.length === 0 && (
                    <option value="">No assigned section</option>
                  )}
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Semester
                </label>
                <StudioSelect
                  value={uploadSemester}
                  onChange={(e) => setUploadSemester(e.target.value)}
                  className="mt-1.5 w-full text-xs"
                >
                  <option value="">All / General</option>
                  {SEMESTER_OPTIONS.map((sem) => (
                    <option key={sem.value} value={sem.value}>
                      {sem.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Subject
                </label>
                <StudioSelect
                  value={subjectId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSubjectId(nextId);
                    const found = subjects.find((s) => s.id === nextId);
                    if (found) {
                      setUploadSemester(String(found.semesterNumber));
                    }
                  }}
                  className="mt-1.5 w-full text-xs"
                >
                  <option value="">None</option>
                  {subjects
                    .filter(
                      (s) =>
                        (!sectionId || s.sectionId === sectionId) &&
                        (!uploadSemester ||
                          String(s.semesterNumber) === uploadSemester)
                    )
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (Sem {s.semesterNumber})
                      </option>
                    ))}
                </StudioSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  {uploadType === "DOCUMENT" ? "Category" : "Unit Tag"}
                </label>
                {uploadType === "DOCUMENT" ? (
                  <StudioSelect
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 w-full text-xs"
                  >
                    <option value="GENERAL">General</option>
                    <option value="SYLLABUS">Syllabus</option>
                    <option value="QUESTION_PAPER">Question Paper</option>
                    <option value="CIRCULAR">Circular</option>
                  </StudioSelect>
                ) : (
                  <input
                    value={unitTag}
                    onChange={(e) => setUnitTag(e.target.value)}
                    placeholder="Unit 1 / Module 2"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Description
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short summary for students (optional)"
                  className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Tags (comma-separated) &amp; Visibility
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2.5">
                  <input
                    value={tagsRaw}
                    onChange={(e) => setTagsRaw(e.target.value)}
                    placeholder="trees, exam"
                    className="rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                  <StudioSelect
                    value={isFaculty ? visibility : "SECTION"}
                    onChange={(e) =>
                      setVisibility(
                        e.target.value as "SECTION" | "DEPARTMENT" | "ORGANIZATION"
                      )
                    }
                    disabled={!isFaculty}
                    className="w-full text-xs"
                  >
                    <option value="SECTION">Section only</option>
                    {isFaculty && (
                      <>
                        <option value="DEPARTMENT">Department</option>
                        {canPublishOrgWide && (
                          <option value="ORGANIZATION">Organization</option>
                        )}
                      </>
                    )}
                  </StudioSelect>
                </div>
              </div>
            </div>

            <FileDropzone
              file={file}
              onFileSelect={(selected) => {
                setFile(selected);
                if (selected) setError(null);
              }}
              accept={ALLOWED_EXTENSIONS_BY_TYPE[uploadType]
                .map((ext) => `.${ext}`)
                .join(",")}
              allowedExtensions={ALLOWED_EXTENSIONS_BY_TYPE[uploadType]}
              maxUploadMb={maxUploadMb}
              disabled={uploading}
            />

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
              <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-bg-subtle/60 px-3.5 py-2 text-xs font-medium text-ink transition hover:border-line-strong">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={(e) => setAllowDownload(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-500"
                />
                Allow download (uncheck for view-only)
              </label>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink shadow-[0_10px_26px_-10px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {uploading ? "Uploading..." : "Upload & Publish"}
              </button>
            </div>
          </form>
        </SpotlightCard>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border border-line bg-bg-elev p-1">
          {(["ALL", "NOTE", "DOCUMENT", "PPT"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                typeTab === t
                  ? "bg-accent text-accent-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {t === "ALL" ? "All" : t}
            </button>
          ))}
        </div>

        <StudioSelect
          value={semesterFilter}
          onChange={(e) => setSemesterFilter(e.target.value)}
          className="text-xs"
        >
          <option value="">All semesters</option>
          {SEMESTER_OPTIONS.map((sem) => (
            <option key={sem.value} value={sem.value}>
              {sem.label}
            </option>
          ))}
        </StudioSelect>

        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, tags, unit, or filename..."
            className="w-full rounded-xl border border-line bg-bg-elev py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
          />
        </div>

        <StudioSelect
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="text-xs"
        >
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </StudioSelect>

        <StudioSelect
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value)}
          className="text-xs"
        >
          <option value="">All sections</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </StudioSelect>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {filtered.length === 0 ? (
          <p className="col-span-full rounded-2xl border border-line bg-bg-elev p-8 text-center text-sm text-ink-muted">
            No matching study materials found.
          </p>
        ) : (
          filtered.map((item) => {
            const base =
              item.type === "NOTE"
                ? "/notes"
                : item.type === "DOCUMENT"
                  ? "/documents"
                  : "/ppt";
            const Icon =
              item.type === "NOTE"
                ? BookOpen
                : item.type === "DOCUMENT"
                  ? FileText
                  : Presentation;

            return (
              <SpotlightCard
                key={item.id}
                className="flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`${base}/${item.id}`}
                      className="flex items-center gap-2 text-base font-bold text-ink transition hover:text-accent"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-accent" />
                      <span>{item.title}</span>
                    </Link>
                    <span className="rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                      {item.type} · v{item.version}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Uploaded by{" "}
                    <span className="font-semibold text-ink">
                      {item.uploaderName}
                    </span>{" "}
                    · <UploadedAt value={item.createdAt} />
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {item.fileName} · {(item.fileSizeBytes / 1024).toFixed(0)} KB ·{" "}
                    {item.downloadCount} downloads
                  </p>
                  {item.description && (
                    <p className="mt-2 line-clamp-2 text-xs text-ink-muted">
                      {item.description}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {item.semesterLabel && (
                      <span className="rounded-md bg-cyan-500/12 px-2 py-0.5 text-[11px] font-medium text-cyan-500">
                        {item.semesterLabel}
                      </span>
                    )}
                    {item.subjectName && (
                      <span className="rounded-md bg-accent/12 px-2 py-0.5 text-[11px] font-medium text-accent">
                        {item.subjectName}
                      </span>
                    )}
                    {item.unitTag && (
                      <span className="rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] text-ink-muted">
                        {item.unitTag}
                      </span>
                    )}
                    {item.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] text-ink-muted"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                  <Link
                    href={`${base}/${item.id}`}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Open &amp; Preview →
                  </Link>
                  <ShareButton
                    organizationId={organizationId}
                    targetType={item.type}
                    targetId={item.id}
                    permanentPath={`${base}/${item.id}`}
                    allowPublicShareLinks={allowPublicShareLinks}
                    compact
                  />
                </div>
              </SpotlightCard>
            );
          })
        )}
      </div>
    </div>
  );
}
