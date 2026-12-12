"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, FileText, Loader2, Presentation, Search, Upload } from "lucide-react";
import { ShareButton } from "@/components/share-button";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  formatSemesterLabel,
  getDefaultSemesterPair,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";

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

interface ContentLibraryProps {
  organizationId: string;
  initialItems: ContentCardItem[];
  sections: SectionOption[];
  subjects: SubjectOption[];
  canUpload: boolean;
  allowPublicShareLinks: boolean;
  maxUploadMb: number;
}

export function ContentLibrary({
  organizationId,
  initialItems,
  sections,
  subjects,
  canUpload,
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
  const [sectionId, setSectionId] = useState(initialSection?.id ?? "");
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
    if (!file) {
      setError("Please select a file to upload.");
      return;
    }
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
            nodeLevel: sectionId ? "SECTION" : "ORG",
            nodeId: sectionId || organizationId,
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
          nodeLevel: sectionId ? "SECTION" : "ORG",
          nodeId: sectionId || organizationId,
          semesterNumber: uploadSemester ? Number(uploadSemester) : null,
          subjectId: subjectId || null,
          unitTag,
          category,
          tags: tagsRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          visibility,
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
          <h1 className="text-2xl font-bold tracking-tight">Content Library</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Browse and search notes, documents, and PPTs (max {maxUploadMb} MB per file).
          </p>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Upload className="h-4 w-4" />
            {showUpload ? "Close Upload" : "Upload Material"}
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {showUpload && canUpload && (
        <form
          onSubmit={handleUpload}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold">Upload Note, Document, or PPT</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">Type</label>
              <StudioSelect
                value={uploadType}
                onChange={(e) =>
                  setUploadType(e.target.value as "NOTE" | "DOCUMENT" | "PPT")
                }
                className="mt-1 w-full"
              >
                <option value="NOTE">Notes (PDF, DOCX, MD, Image)</option>
                <option value="DOCUMENT">Document (PDF, DOCX, XLSX, TXT)</option>
                <option value="PPT">PPT (PPT, PPTX, PDF)</option>
              </StudioSelect>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium">Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Unit 3 Trees and Graphs"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium">Section</label>
              <StudioSelect
                value={sectionId}
                onChange={(e) => {
                  const nextSecId = e.target.value;
                  setSectionId(nextSecId);
                  const sec = sections.find((s) => s.id === nextSecId);
                  if (sec?.yearNumber) {
                    const [first] = getDefaultSemesterPair(sec.yearNumber);
                    setUploadSemester(String(first));
                  }
                }}
                className="mt-1 w-full text-xs"
              >
                <option value="">Organization-wide</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </StudioSelect>
            </div>
            <div>
              <label className="block text-xs font-medium">Semester</label>
              <StudioSelect
                value={uploadSemester}
                onChange={(e) => setUploadSemester(e.target.value)}
                className="mt-1 w-full text-xs"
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
              <label className="block text-xs font-medium">Subject</label>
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
                className="mt-1 w-full text-xs"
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
              <label className="block text-xs font-medium">
                {uploadType === "DOCUMENT" ? "Category" : "Unit Tag"}
              </label>
              {uploadType === "DOCUMENT" ? (
                <StudioSelect
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full text-xs"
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
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium">Description</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Tags (comma-separated) & Visibility
              </label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="trees, exam"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <StudioSelect
                  value={visibility}
                  onChange={(e) =>
                    setVisibility(
                      e.target.value as "SECTION" | "DEPARTMENT" | "ORGANIZATION"
                    )
                  }
                  className="w-full text-xs"
                >
                  <option value="SECTION">Section only</option>
                  <option value="DEPARTMENT">Department</option>
                  <option value="ORGANIZATION">Organization</option>
                </StudioSelect>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="file"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-xs"
            />
            <label className="inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={allowDownload}
                onChange={(e) => setAllowDownload(e.target.checked)}
              />
              Allow download (uncheck for view-only)
            </label>
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Upload & Publish
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(["ALL", "NOTE", "DOCUMENT", "PPT"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                typeTab === t
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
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

        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, tags, unit, or filename..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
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
          <p className="col-span-full rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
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
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`${base}/${item.id}`}
                      className="flex items-center gap-2 text-base font-bold hover:text-indigo-600"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-indigo-600" />
                      <span>{item.title}</span>
                    </Link>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold dark:bg-slate-800">
                      {item.type} · v{item.version}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.fileName} · {(item.fileSizeBytes / 1024).toFixed(0)} KB ·{" "}
                    {item.downloadCount} downloads
                  </p>
                  {item.description && (
                    <p className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {item.description}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {item.semesterLabel && (
                      <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-[11px] font-medium text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                        {item.semesterLabel}
                      </span>
                    )}
                    {item.subjectName && (
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                        {item.subjectName}
                      </span>
                    )}
                    {item.unitTag && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-slate-800">
                        {item.unitTag}
                      </span>
                    )}
                    {item.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <Link
                    href={`${base}/${item.id}`}
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    Open & Preview →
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
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
