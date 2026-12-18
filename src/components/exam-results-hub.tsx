"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pencil,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { UploadedAt } from "@/components/uploaded-at";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { StudioSelect } from "@/components/ui/studio-select";
import { triggerBrowserDownload, uploadOrgFile } from "@/lib/client-upload";
import {
  applySubjectMappingsToRecords,
  EXAM_RESULT_TYPE_OPTIONS,
  formatExamResultTypeLabel,
  type ExamResultSubjectMapping,
  type ExamResultSubjectScore,
  type ExamResultTypeValue,
  type OrgSubjectCatalogEntry,
  type ParsedExamResultRow,
} from "@/lib/exam-results";
import {
  formatSemesterLabel,
  getDefaultSemesterPair,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";
import { ALLOWED_EXTENSIONS_BY_UPLOAD_KIND } from "@/lib/upload-rules";
import { normalizeRollNumber } from "@/lib/validators";

export interface ResultStructureTreeRegulation {
  id: string;
  name: string;
  archivedAt: string | null;
  departments: {
    id: string;
    name: string;
    code: string;
    archivedAt: string | null;
    batches: {
      id: string;
      name: string;
      startYear: number | null;
      endYear: number | null;
      archivedAt: string | null;
      years: {
        id: string;
        yearNumber: number;
        label: string;
        archivedAt: string | null;
        semesters: {
          id: string;
          semesterNumber: number;
          label: string;
          archivedAt: string | null;
        }[];
        sections: {
          id: string;
          name: string;
          archivedAt: string | null;
        }[];
      }[];
    }[];
  }[];
}

export interface StaffExamResultBatchSummary {
  id: string;
  organizationId: string;
  regulationId: string | null;
  departmentId: string | null;
  batchId: string | null;
  yearId: string | null;
  semesterId: string | null;
  semesterNumber: number | null;
  sectionId: string | null;
  examType: ExamResultTypeValue;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  createdAt: string;
  updatedAt: string;
  regulation: { id: string; name: string } | null;
  department: { id: string; code: string; name: string } | null;
  batch: { id: string; name: string } | null;
  year: { id: string; yearNumber: number; label: string } | null;
  semester: { id: string; semesterNumber: number; label: string } | null;
  section: { id: string; name: string } | null;
  uploadedBy: { id: string; name: string; email: string; username: string | null };
  recordCount: number;
  downloadUrl: string;
}

export interface PublicExamResultMatch {
  id: string;
  rollNumber: string;
  studentName: string | null;
  subjects: ExamResultSubjectScore[];
  totalMarks: string | null;
  maxMarks: string | null;
  percentage: string | null;
  sgpa: string | null;
  cgpa: string | null;
  overallGrade: string | null;
  overallStatus: string | null;
  remarks: string | null;
  createdAt: string;
  resultBatch: {
    id: string;
    title: string;
    description: string | null;
    examType: ExamResultTypeValue;
    semesterNumber: number | null;
    createdAt: string;
    regulation: { id: string; name: string } | null;
    department: { id: string; code: string; name: string } | null;
    batch: { id: string; name: string } | null;
    year: { id: string; yearNumber: number; label: string } | null;
    semester: { id: string; semesterNumber: number; label: string } | null;
    section: { id: string; name: string } | null;
  };
}

interface ExamResultsHubProps {
  organizationId: string;
  maxUploadMb: number;
  defaultRollNumber?: string | null;
  lookupTree: ResultStructureTreeRegulation[];
  uploadTree: ResultStructureTreeRegulation[];
  subjectCatalog: OrgSubjectCatalogEntry[];
  canUpload: boolean;
  canViewDocuments: boolean;
  canTargetOrgScope: boolean;
  initialBatches: StaffExamResultBatchSummary[];
}

function buildInitialSubjectMappings(
  rows: readonly ParsedExamResultRow[]
): ExamResultSubjectMapping[] {
  const seen = new Set<string>();
  const mappings: ExamResultSubjectMapping[] = [];
  for (const row of rows) {
    for (const sub of row.subjects) {
      const codeKey = sub.subjectCode ?? "";
      const key = `${codeKey.toLowerCase()}|${sub.subjectName.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        mappings.push({
          fromSubjectName: sub.subjectName,
          fromSubjectCode: sub.subjectCode ?? null,
          subjectCode: sub.subjectCode ?? null,
          subjectName: sub.subjectName,
          remove: false,
        });
      }
    }
  }
  return mappings;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getStatusBadgeClasses(status: string | null | undefined): string {
  const upper = (status ?? "").trim().toUpperCase();
  if (
    upper.includes("FAIL") ||
    upper === "F" ||
    upper.includes("DETAINED") ||
    upper === "MP"
  ) {
    return "border-rose-500/35 bg-rose-500/12 text-rose-400";
  }
  if (upper === "AB" || upper.includes("ABSENT")) {
    return "border-amber-500/35 bg-amber-500/12 text-amber-400";
  }
  if (
    upper.includes("PASS") ||
    upper === "P" ||
    upper.includes("PROMOT") ||
    upper.includes("COMPLET")
  ) {
    return "border-emerald-500/35 bg-emerald-500/12 text-emerald-400";
  }
  return "border-line bg-bg-subtle text-ink-muted";
}

function buildHierarchyLabels(meta: {
  regulation?: { name: string } | null;
  department?: { code: string; name: string } | null;
  batch?: { name: string } | null;
  year?: { label: string } | null;
  semesterNumber?: number | null;
  semester?: { label: string } | null;
  section?: { name: string } | null;
}): string[] {
  const parts: string[] = [];
  if (meta.regulation?.name) parts.push(meta.regulation.name);
  if (meta.department) {
    parts.push(
      meta.department.code
        ? `${meta.department.code} (${meta.department.name})`
        : meta.department.name
    );
  }
  if (meta.batch?.name) parts.push(meta.batch.name);
  if (meta.year?.label) parts.push(meta.year.label);
  if (meta.semester?.label) {
    parts.push(meta.semester.label);
  } else {
    const semLabel = formatSemesterLabel(meta.semesterNumber);
    if (semLabel) parts.push(semLabel);
  }
  if (meta.section?.name) parts.push(`Section ${meta.section.name}`);
  return parts;
}

export function ExamResultsHub({
  organizationId,
  maxUploadMb,
  defaultRollNumber,
  lookupTree,
  uploadTree,
  subjectCatalog,
  canUpload,
  canViewDocuments,
  canTargetOrgScope,
  initialBatches,
}: ExamResultsHubProps) {
  const studioDialog = useStudioDialog();

  const [activeTab, setActiveTab] = useState<"lookup" | "documents">("lookup");

  // Search / Lookup filters (all members)
  const [rollNumberQuery, setRollNumberQuery] = useState(defaultRollNumber ?? "");
  const [searchRegId, setSearchRegId] = useState("");
  const [searchDeptId, setSearchDeptId] = useState("");
  const [searchBatchId, setSearchBatchId] = useState("");
  const [searchYearVal, setSearchYearVal] = useState("");
  const [searchSemester, setSearchSemester] = useState("");
  const [searchExamType, setSearchExamType] = useState("");
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchedRoll, setSearchedRoll] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<PublicExamResultMatch[]>([]);

  // Faculty state
  const [batches, setBatches] = useState<StaffExamResultBatchSummary[]>(initialBatches);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [uploadRegId, setUploadRegId] = useState(() => {
    const activeRegs = uploadTree.filter((r) => !r.archivedAt);
    return activeRegs.length === 1 ? activeRegs[0].id : activeRegs[0]?.id ?? "";
  });
  const [uploadDeptId, setUploadDeptId] = useState(() => {
    const activeRegs = uploadTree.filter((r) => !r.archivedAt);
    const firstReg = activeRegs[0];
    const depts = firstReg?.departments.filter((d) => !d.archivedAt) ?? [];
    return depts.length === 1 ? depts[0].id : "";
  });
  const [uploadBatchId, setUploadBatchId] = useState("");
  const [uploadYearId, setUploadYearId] = useState("");
  const [uploadSectionId, setUploadSectionId] = useState("");
  const [uploadSemester, setUploadSemester] = useState("1");
  const [uploadExamType, setUploadExamType] = useState<ExamResultTypeValue>("SEMESTER");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadedDocMeta, setUploadedDocMeta] = useState<{
    fileUrl: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
  } | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [parsedRows, setParsedRows] = useState<ParsedExamResultRow[]>([]);
  const [uploadSubjectMappings, setUploadSubjectMappings] = useState<
    ExamResultSubjectMapping[]
  >([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Faculty batch detail / edit modal state
  const [editingBatch, setEditingBatch] = useState<StaffExamResultBatchSummary | null>(
    null
  );
  const [loadingBatchDetail, setLoadingBatchDetail] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editExamType, setEditExamType] = useState<ExamResultTypeValue>("SEMESTER");
  const [editSemester, setEditSemester] = useState("");
  const [viewBatchRecords, setViewBatchRecords] = useState<ParsedExamResultRow[]>([]);
  const [editSubjectMappings, setEditSubjectMappings] = useState<
    ExamResultSubjectMapping[]
  >([]);
  const [editReplacementFile, setEditReplacementFile] = useState<File | null>(null);
  const [editReplacementDocMeta, setEditReplacementDocMeta] = useState<{
    fileUrl: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
  } | null>(null);
  const [editHasReplacedRecords, setEditHasReplacedRecords] = useState(false);
  const [reparsingEditFile, setReparsingEditFile] = useState(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [editModalNotice, setEditModalNotice] = useState<string | null>(null);
  const [batchRecordFilter, setBatchRecordFilter] = useState("");
  const [savingBatchEdit, setSavingBatchEdit] = useState(false);
  const [deletingBatchId, setDeletingBatchId] = useState<string | null>(null);

  // Active lookup dropdown options
  const activeLookupRegs = useMemo(
    () => lookupTree.filter((r) => !r.archivedAt),
    [lookupTree]
  );

  const lookupDepartments = useMemo(() => {
    const regs = searchRegId
      ? activeLookupRegs.filter((r) => r.id === searchRegId)
      : activeLookupRegs;
    const list: { id: string; label: string }[] = [];
    for (const reg of regs) {
      for (const dept of reg.departments) {
        if (dept.archivedAt) continue;
        const label = searchRegId
          ? `${dept.code} · ${dept.name}`
          : `${dept.code} · ${dept.name} (${reg.name})`;
        list.push({ id: dept.id, label });
      }
    }
    return list;
  }, [activeLookupRegs, searchRegId]);

  const lookupBatches = useMemo(() => {
    const regs = searchRegId
      ? activeLookupRegs.filter((r) => r.id === searchRegId)
      : activeLookupRegs;
    const list: { id: string; label: string }[] = [];
    for (const reg of regs) {
      for (const dept of reg.departments) {
        if (dept.archivedAt) continue;
        if (searchDeptId && dept.id !== searchDeptId) continue;
        for (const batch of dept.batches) {
          if (batch.archivedAt) continue;
          const label = searchDeptId
            ? batch.name
            : `${batch.name} (${dept.code} · ${reg.name})`;
          list.push({ id: batch.id, label });
        }
      }
    }
    return list;
  }, [activeLookupRegs, searchRegId, searchDeptId]);

  const lookupYears = useMemo(() => {
    if (searchBatchId) {
      for (const reg of activeLookupRegs) {
        for (const dept of reg.departments) {
          const batch = dept.batches.find((b) => b.id === searchBatchId);
          if (batch) {
            return batch.years
              .filter((y) => !y.archivedAt)
              .sort((a, b) => a.yearNumber - b.yearNumber)
              .map((y) => ({
                value: y.id,
                label: y.label,
                yearNumber: y.yearNumber,
              }));
          }
        }
      }
    }

    const nums = new Set<number>();
    for (const reg of activeLookupRegs) {
      if (searchRegId && reg.id !== searchRegId) continue;
      for (const dept of reg.departments) {
        if (dept.archivedAt) continue;
        if (searchDeptId && dept.id !== searchDeptId) continue;
        for (const batch of dept.batches) {
          if (batch.archivedAt) continue;
          for (const yr of batch.years) {
            if (!yr.archivedAt) nums.add(yr.yearNumber);
          }
        }
      }
    }
    const sorted = Array.from(nums).sort((a, b) => a - b);
    return (sorted.length > 0 ? sorted : [1, 2, 3, 4]).map((n) => ({
      value: `num:${n}`,
      label: `Year ${n}`,
      yearNumber: n,
    }));
  }, [activeLookupRegs, searchRegId, searchDeptId, searchBatchId]);

  // Active upload dropdown options (faculty scoped)
  const activeUploadRegs = useMemo(
    () => uploadTree.filter((r) => !r.archivedAt),
    [uploadTree]
  );

  const uploadDepts = useMemo(() => {
    const reg = activeUploadRegs.find((r) => r.id === uploadRegId);
    if (!reg) return [];
    return reg.departments.filter((d) => !d.archivedAt);
  }, [activeUploadRegs, uploadRegId]);

  const uploadBatches = useMemo(() => {
    const dept = uploadDepts.find((d) => d.id === uploadDeptId);
    if (!dept) return [];
    return dept.batches.filter((b) => !b.archivedAt);
  }, [uploadDepts, uploadDeptId]);

  const uploadYears = useMemo(() => {
    const batch = uploadBatches.find((b) => b.id === uploadBatchId);
    if (!batch) return [];
    return batch.years
      .filter((y) => !y.archivedAt)
      .sort((a, b) => a.yearNumber - b.yearNumber);
  }, [uploadBatches, uploadBatchId]);

  const uploadSections = useMemo(() => {
    const yr = uploadYears.find((y) => y.id === uploadYearId);
    if (!yr) return [];
    return yr.sections.filter((s) => !s.archivedAt);
  }, [uploadYears, uploadYearId]);

  const uploadTargetNode = useMemo((): {
    nodeLevel: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
    nodeId: string;
  } => {
    if (uploadSectionId) return { nodeLevel: "SECTION", nodeId: uploadSectionId };
    if (uploadYearId) return { nodeLevel: "YEAR", nodeId: uploadYearId };
    if (uploadBatchId) return { nodeLevel: "BATCH", nodeId: uploadBatchId };
    if (uploadDeptId) return { nodeLevel: "DEPARTMENT", nodeId: uploadDeptId };
    if (uploadRegId) return { nodeLevel: "REGULATION", nodeId: uploadRegId };
    return { nodeLevel: "ORG", nodeId: organizationId };
  }, [
    uploadSectionId,
    uploadYearId,
    uploadBatchId,
    uploadDeptId,
    uploadRegId,
    organizationId,
  ]);

  function resetSearchFilters() {
    setSearchRegId("");
    setSearchDeptId("");
    setSearchBatchId("");
    setSearchYearVal("");
    setSearchSemester("");
    setSearchExamType("");
  }

  async function handleSearchSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const normalized = normalizeRollNumber(rollNumberQuery);
    if (normalized.length < 3) {
      setSearchError(
        "Enter at least 3 characters of the Roll Number to search exam results."
      );
      return;
    }

    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    setSearchedRoll(normalized);

    try {
      const params = new URLSearchParams();
      params.set("rollNumber", normalized);
      if (searchRegId) params.set("regulationId", searchRegId);
      if (searchDeptId) params.set("departmentId", searchDeptId);
      if (searchBatchId) params.set("batchId", searchBatchId);
      if (searchYearVal) {
        if (searchYearVal.startsWith("num:")) {
          params.set("yearNumber", searchYearVal.slice(4));
        } else {
          params.set("yearId", searchYearVal);
        }
      }
      if (searchSemester) params.set("semesterNumber", searchSemester);
      if (searchExamType) params.set("examType", searchExamType);

      const res = await fetch(
        `/api/org/${organizationId}/results/search?${params.toString()}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to search exam results.");
      }
      setSearchResults(data.results ?? []);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : "Failed to search exam results."
      );
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleFileSelected(file: File | null) {
    setUploadFile(file);
    setUploadError(null);
    setUploadSuccess(null);
    setParseWarnings([]);
    setUploadedDocMeta(null);

    if (!file) {
      setParsedRows([]);
      setUploadSubjectMappings([]);
      return;
    }

    if (
      !canTargetOrgScope &&
      !uploadRegId &&
      !uploadDeptId &&
      !uploadBatchId &&
      !uploadYearId &&
      !uploadSectionId
    ) {
      setUploadError(
        "Select a Regulation, Department, Batch, Year, or Section before uploading."
      );
      setUploadFile(null);
      return;
    }

    setParsingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (uploadDeptId) formData.append("departmentId", uploadDeptId);
      if (uploadSemester) formData.append("semesterNumber", uploadSemester);

      const [uploaded, parseRes] = await Promise.all([
        uploadOrgFile({
          organizationId,
          contentType: "EXAM_RESULT_DOCUMENT",
          file,
          nodeLevel: uploadTargetNode.nodeLevel,
          nodeId: uploadTargetNode.nodeId,
        }),
        fetch(`/api/org/${organizationId}/results/parse`, {
          method: "POST",
          body: formData,
        }),
      ]);
      setUploadedDocMeta(uploaded);

      if (!uploadTitle.trim()) {
        const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ");
        setUploadTitle(baseName);
      }

      const parseData = await parseRes.json();
      if (!parseRes.ok) {
        throw new Error(parseData.error || "Failed to parse exam result file.");
      }

      const recs = (parseData.records ?? []) as ParsedExamResultRow[];
      setParsedRows(recs);
      setUploadSubjectMappings(buildInitialSubjectMappings(recs));
      setParseWarnings(parseData.warnings ?? []);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not upload and parse file."
      );
      setUploadedDocMeta(null);
      setUploadSubjectMappings([]);
    } finally {
      setParsingFile(false);
    }
  }

  async function handlePublishBatch(e: React.FormEvent) {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    if (!uploadedDocMeta) {
      setUploadError("Please upload an exam result document first.");
      return;
    }
    if (!uploadTitle.trim()) {
      setUploadError("Enter a title for this exam result sheet.");
      return;
    }

    const validRecords = parsedRows.filter(
      (r) => normalizeRollNumber(r.rollNumber).length >= 2
    );
    if (validRecords.length === 0) {
      setUploadError(
        "No roll-number exam records were extracted from this document. Please upload an Excel (.xlsx), CSV (.csv), Word (.docx), or text-based PDF result file."
      );
      return;
    }

    const mappedRecords = applySubjectMappingsToRecords(
      validRecords,
      uploadSubjectMappings
    );

    setPublishing(true);
    try {
      const res = await fetch(`/api/org/${organizationId}/results`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nodeLevel: uploadTargetNode.nodeLevel,
          nodeId: uploadTargetNode.nodeId,
          semesterNumber: uploadSemester ? Number(uploadSemester) : null,
          examType: uploadExamType,
          title: uploadTitle.trim(),
          description: uploadDescription.trim(),
          document: uploadedDocMeta,
          records: mappedRecords.map((row) => ({
            ...row,
            rollNumber: normalizeRollNumber(row.rollNumber),
            subjects: row.subjects.filter((s) => s.subjectName.trim().length > 0),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish exam results.");
      }

      setBatches((prev) => [data.batch, ...prev]);
      setUploadSuccess(
        `Published "${data.batch.title}" (${data.batch.recordCount} student record${
          data.batch.recordCount === 1 ? "" : "s"
        }). Students can now view their marks via Roll Number lookup.`
      );
      setUploadTitle("");
      setUploadDescription("");
      setUploadFile(null);
      setUploadedDocMeta(null);
      setParsedRows([]);
      setUploadSubjectMappings([]);
      setParseWarnings([]);
      setShowUploadForm(false);
      setActiveTab("documents");
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to publish exam results."
      );
    } finally {
      setPublishing(false);
    }
  }

  function closeEditBatchModal() {
    setEditingBatch(null);
    setEditModalError(null);
    setEditModalNotice(null);
  }

  async function openEditBatchById(
    batchId: string,
    fallbackSummary?: StaffExamResultBatchSummary
  ) {
    setUploadError(null);
    setEditModalError(null);
    setEditModalNotice(null);
    if (fallbackSummary) {
      setEditingBatch(fallbackSummary);
      setEditTitle(fallbackSummary.title);
      setEditDescription(fallbackSummary.description ?? "");
      setEditExamType(fallbackSummary.examType);
      setEditSemester(
        fallbackSummary.semesterNumber
          ? String(fallbackSummary.semesterNumber)
          : ""
      );
    }
    setViewBatchRecords([]);
    setEditSubjectMappings([]);
    setEditReplacementFile(null);
    setEditReplacementDocMeta(null);
    setEditHasReplacedRecords(false);
    setBatchRecordFilter("");
    setLoadingBatchDetail(true);

    try {
      const res = await fetch(`/api/org/${organizationId}/results/${batchId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to load exam result records.");
      }
      if (data.batch) {
        setEditingBatch(data.batch);
        setEditTitle(data.batch.title);
        setEditDescription(data.batch.description ?? "");
        setEditExamType(data.batch.examType);
        setEditSemester(
          data.batch.semesterNumber ? String(data.batch.semesterNumber) : ""
        );
      }
      const loadedRecords = (data.records ?? []) as ParsedExamResultRow[];
      setViewBatchRecords(loadedRecords);
      setEditSubjectMappings(buildInitialSubjectMappings(loadedRecords));
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to load batch details."
      );
      setEditingBatch(null);
    } finally {
      setLoadingBatchDetail(false);
    }
  }

  async function openEditBatchModal(batch: StaffExamResultBatchSummary) {
    await openEditBatchById(batch.id, batch);
  }

  async function handleReplacementFileSelected(file: File | null) {
    if (!editingBatch) return;
    setEditReplacementFile(file);
    setEditReplacementDocMeta(null);
    setUploadError(null);
    setEditModalError(null);
    setEditModalNotice(null);
    if (!file) return;

    setReparsingEditFile(true);
    try {
      const targetNode = editingBatch.sectionId
        ? { nodeLevel: "SECTION" as const, nodeId: editingBatch.sectionId }
        : editingBatch.yearId
          ? { nodeLevel: "YEAR" as const, nodeId: editingBatch.yearId }
          : editingBatch.batchId
            ? { nodeLevel: "BATCH" as const, nodeId: editingBatch.batchId }
            : editingBatch.departmentId
              ? {
                  nodeLevel: "DEPARTMENT" as const,
                  nodeId: editingBatch.departmentId,
                }
              : editingBatch.regulationId
                ? {
                    nodeLevel: "REGULATION" as const,
                    nodeId: editingBatch.regulationId,
                  }
                : { nodeLevel: "ORG" as const, nodeId: organizationId };

      const formData = new FormData();
      formData.append("file", file);
      if (editingBatch.departmentId) {
        formData.append("departmentId", editingBatch.departmentId);
      }
      if (editSemester) {
        formData.append("semesterNumber", editSemester);
      }

      const [uploaded, parseRes] = await Promise.all([
        uploadOrgFile({
          organizationId,
          contentType: "EXAM_RESULT_DOCUMENT",
          file,
          nodeLevel: targetNode.nodeLevel,
          nodeId: targetNode.nodeId,
        }),
        fetch(`/api/org/${organizationId}/results/parse`, {
          method: "POST",
          body: formData,
        }),
      ]);
      const parseData = await parseRes.json();
      if (!parseRes.ok) {
        throw new Error(parseData.error || "Failed to parse replacement file.");
      }

      const recs = (parseData.records ?? []) as ParsedExamResultRow[];
      if (recs.length === 0) {
        throw new Error(
          parseData.warnings?.[0] ||
            "No roll-number result records were extracted from that file."
        );
      }

      const nextMappings = buildInitialSubjectMappings(recs);
      const genericCols = nextMappings.filter((m) =>
        /^Column\s+\d+$/i.test(m.subjectName.trim())
      ).length;
      setEditReplacementDocMeta(uploaded);
      setViewBatchRecords(recs);
      setEditSubjectMappings(nextMappings);
      setEditHasReplacedRecords(true);
      setEditModalNotice(
        genericCols > 0
          ? `Extracted ${recs.length} students across ${nextMappings.length} columns. Map the highlighted generic columns below, then click Save Changes.`
          : `Extracted ${recs.length} students across ${nextMappings.length} subject${nextMappings.length === 1 ? "" : "s"} — click Save Changes to apply.`
      );
    } catch (err) {
      setEditModalError(
        err instanceof Error ? err.message : "Could not re-parse uploaded file."
      );
      setEditReplacementFile(null);
    } finally {
      setReparsingEditFile(false);
    }
  }

  async function handleSaveBatchEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBatch) return;

    const hasUnmappedGenericColumns = editSubjectMappings.some(
      (m) => !m.remove && /^Column\s+\d+$/i.test(m.subjectName.trim())
    );
    const hasMappingChanges = editSubjectMappings.some(
      (m) =>
        Boolean(m.remove) ||
        m.subjectName.trim() !== m.fromSubjectName.trim() ||
        (m.subjectCode ?? "") !== (m.fromSubjectCode ?? "")
    );
    const hasMetaChanges =
      editTitle.trim() !== (editingBatch.title ?? "").trim() ||
      (editDescription.trim() || "") !==
        (editingBatch.description ?? "").trim() ||
      editExamType !== editingBatch.examType ||
      (editSemester ? Number(editSemester) : null) !==
        (editingBatch.semesterNumber ?? null);

    if (
      !editHasReplacedRecords &&
      !hasMappingChanges &&
      !hasMetaChanges &&
      hasUnmappedGenericColumns
    ) {
      setEditModalError(
        "No changes selected yet — drop your PDF/Excel file above to re-extract subjects, or pick configured subjects from the dropdowns below before clicking Save Changes."
      );
      return;
    }

    setSavingBatchEdit(true);
    setUploadError(null);
    setEditModalError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/results/${editingBatch.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: editTitle.trim(),
            description: editDescription.trim() || null,
            examType: editExamType,
            semesterNumber: editSemester ? Number(editSemester) : null,
            ...(editReplacementDocMeta
              ? { document: editReplacementDocMeta }
              : {}),
            ...(editHasReplacedRecords
              ? {
                  records: viewBatchRecords.map((row) => ({
                    ...row,
                    rollNumber: normalizeRollNumber(row.rollNumber),
                    subjects: (row.subjects ?? []).filter(
                      (s) => s.subjectName.trim().length > 0
                    ),
                  })),
                }
              : {}),
            ...(editSubjectMappings.length > 0
              ? { subjectMappings: editSubjectMappings }
              : {}),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to update exam results.");
      }
      setBatches((prev) =>
        prev.map((item) => (item.id === editingBatch.id ? data.batch : item))
      );
      closeEditBatchModal();
      setUploadSuccess("Exam result sheet updated.");
      if (hasSearched && searchedRoll) {
        void handleSearchSubmit();
      }
    } catch (err) {
      setEditModalError(
        err instanceof Error ? err.message : "Failed to update exam results."
      );
    } finally {
      setSavingBatchEdit(false);
    }
  }

  async function handleDeleteBatch(batch: StaffExamResultBatchSummary) {
    const confirmed = await studioDialog.confirm({
      title: "Delete Exam Result Sheet",
      description: `Remove "${batch.title}" (${batch.recordCount} student records) from published exam results?`,
      confirmLabel: "Delete Result Sheet",
      danger: true,
    });
    if (!confirmed) return;

    setDeletingBatchId(batch.id);
    setUploadError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/results/${batch.id}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete result sheet.");
      }
      setBatches((prev) => prev.filter((b) => b.id !== batch.id));
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to remove exam result batch."
      );
    } finally {
      setDeletingBatchId(null);
    }
  }

  const filteredBatchRecords = useMemo(() => {
    const q = normalizeRollNumber(batchRecordFilter);
    if (!q) return viewBatchRecords;
    return viewBatchRecords.filter(
      (row) =>
        normalizeRollNumber(row.rollNumber).includes(q) ||
        (row.studentName ?? "").toUpperCase().includes(q)
    );
  }, [viewBatchRecords, batchRecordFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-accent">
            <Award className="h-3.5 w-3.5" />
            Exam Results Portal
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
            Exam Results
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {canViewDocuments
              ? "Upload department, batch, year, and semester result sheets, or search individual student results by Roll Number."
              : "Search your exam results by Roll Number across Regulation, Department, Batch, Year, and Semester."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {canViewDocuments && (
            <div className="inline-flex rounded-xl border border-line bg-bg-subtle p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab("lookup")}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  activeTab === "lookup"
                    ? "bg-accent text-accent-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Roll Number Search
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("documents")}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  activeTab === "documents"
                    ? "bg-accent text-accent-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Uploaded Documents ({batches.length})
              </button>
            </div>
          )}

          {canUpload && (
            <button
              type="button"
              onClick={() => {
                setShowUploadForm((prev) => !prev);
                setUploadError(null);
                setUploadSuccess(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink shadow-sm transition hover:brightness-110"
            >
              {showUploadForm ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  Close Uploader
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  Upload Result Document
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {uploadSuccess && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-300">
          {uploadSuccess}
        </div>
      )}
      {uploadError && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
          {uploadError}
        </div>
      )}

      {/* Faculty Upload & Parse Panel */}
      {canUpload && showUploadForm && (
        <SpotlightCard className="p-5 sm:p-6">
          <form onSubmit={handlePublishBatch} className="space-y-5">
            <div className="border-b border-line pb-3">
              <h2 className="text-base font-semibold text-ink">
                Upload Exam Result Document
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Uploaded source documents are restricted strictly to faculty &amp;
                staff. Students only see their own Roll Number result card.
              </p>
            </div>

            {/* Academic Target Hierarchy */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Regulation
                </label>
                <StudioSelect
                  value={uploadRegId}
                  onChange={(e) => {
                    const nextReg = e.target.value;
                    setUploadRegId(nextReg);
                    const regObj = activeUploadRegs.find((r) => r.id === nextReg);
                    const depts =
                      regObj?.departments.filter((d) => !d.archivedAt) ?? [];
                    setUploadDeptId(depts.length === 1 ? depts[0].id : "");
                    setUploadBatchId("");
                    setUploadYearId("");
                    setUploadSectionId("");
                  }}
                  className="mt-1 w-full text-xs"
                >
                  {canTargetOrgScope && (
                    <option value="">Organization-wide</option>
                  )}
                  {activeUploadRegs.map((reg) => (
                    <option key={reg.id} value={reg.id}>
                      {reg.name}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Department
                </label>
                <StudioSelect
                  value={uploadDeptId}
                  disabled={!uploadRegId || uploadDepts.length === 0}
                  onChange={(e) => {
                    setUploadDeptId(e.target.value);
                    setUploadBatchId("");
                    setUploadYearId("");
                    setUploadSectionId("");
                  }}
                  className="mt-1 w-full text-xs"
                >
                  <option value="">All / Select Department</option>
                  {uploadDepts.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.code} · {dept.name}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Batch
                </label>
                <StudioSelect
                  value={uploadBatchId}
                  disabled={!uploadDeptId || uploadBatches.length === 0}
                  onChange={(e) => {
                    setUploadBatchId(e.target.value);
                    setUploadYearId("");
                    setUploadSectionId("");
                  }}
                  className="mt-1 w-full text-xs"
                >
                  <option value="">All / Select Batch</option>
                  {uploadBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {batch.name}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Year
                </label>
                <StudioSelect
                  value={uploadYearId}
                  disabled={!uploadBatchId || uploadYears.length === 0}
                  onChange={(e) => {
                    const nextYrId = e.target.value;
                    setUploadYearId(nextYrId);
                    setUploadSectionId("");
                    const yrObj = uploadYears.find((y) => y.id === nextYrId);
                    if (yrObj) {
                      const [firstSem] = getDefaultSemesterPair(yrObj.yearNumber);
                      setUploadSemester(String(firstSem));
                    }
                  }}
                  className="mt-1 w-full text-xs"
                >
                  <option value="">All / Select Year</option>
                  {uploadYears.map((yr) => (
                    <option key={yr.id} value={yr.id}>
                      {yr.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Semester *
                </label>
                <StudioSelect
                  value={uploadSemester}
                  onChange={(e) => setUploadSemester(e.target.value)}
                  className="mt-1 w-full text-xs"
                >
                  <option value="">Unspecified</option>
                  {SEMESTER_OPTIONS.map((sem) => (
                    <option key={sem.number} value={String(sem.number)}>
                      {sem.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Section (Optional)
                </label>
                <StudioSelect
                  value={uploadSectionId}
                  disabled={!uploadYearId || uploadSections.length === 0}
                  onChange={(e) => setUploadSectionId(e.target.value)}
                  className="mt-1 w-full text-xs"
                >
                  <option value="">All Sections in Year</option>
                  {uploadSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </StudioSelect>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Exam Type *
                </label>
                <StudioSelect
                  value={uploadExamType}
                  onChange={(e) =>
                    setUploadExamType(e.target.value as ExamResultTypeValue)
                  }
                  className="mt-1 w-full text-xs"
                >
                  {EXAM_RESULT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink-muted">
                  Result Title *
                </label>
                <input
                  required
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. R25 B.Tech II Year I Sem Regular Exam Results"
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">
                Notes / Instructions (Optional)
              </label>
              <input
                value={uploadDescription}
                onChange={(e) => setUploadDescription(e.target.value)}
                placeholder="e.g. Published by Examination Cell · Revaluation deadline Oct 25"
                className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <FileDropzone
              file={uploadFile}
              onFileSelect={(f) => void handleFileSelected(f)}
              accept=".xlsx,.csv,.docx,.txt,.pdf"
              allowedExtensions={
                ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.EXAM_RESULT_DOCUMENT
              }
              maxUploadMb={maxUploadMb}
              disabled={parsingFile || publishing}
              label="Attach Exam Result Document (.xlsx, .csv, .docx, .txt, .pdf) *"
            />

            {parsingFile && (
              <div className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2.5 text-xs text-accent">
                <Loader2 className="h-4 w-4 animate-spin" />
                Uploading and extracting student roll numbers &amp; marks...
              </div>
            )}

            {parseWarnings.length > 0 && (
              <div className="space-y-1 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                {parseWarnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}

            {uploadedDocMeta && !parsingFile && parsedRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                  <div className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Ready to publish · Indexed {parsedRows.length} student result
                      {parsedRows.length === 1 ? "" : "s"} from{" "}
                      <span className="font-mono">{uploadedDocMeta.fileName}</span>
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-200/80">
                    {parsedRows
                      .slice(0, 3)
                      .map((r) => r.rollNumber)
                      .join(", ")}
                    {parsedRows.length > 3 ? ` +${parsedRows.length - 3} more` : ""}
                  </span>
                </div>

                {uploadSubjectMappings.length > 0 && (
                  <SubjectMappingPanel
                    title="Detected Subject Codes & Names (Applies to All Students)"
                    mappings={uploadSubjectMappings}
                    onChange={setUploadSubjectMappings}
                    subjectCatalog={subjectCatalog}
                    departmentId={uploadDeptId || null}
                    semesterNumber={
                      uploadSemester ? Number(uploadSemester) : null
                    }
                    sampleRecords={parsedRows}
                  />
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setShowUploadForm(false)}
                className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  publishing ||
                  parsingFile ||
                  !uploadedDocMeta ||
                  parsedRows.length === 0
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-ink shadow-sm transition hover:brightness-110 disabled:opacity-50"
              >
                {publishing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Publishing Results...
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Publish Exam Results
                  </>
                )}
              </button>
            </div>
          </form>
        </SpotlightCard>
      )}

      {/* Roll Number Search View (visible to ALL members; default tab) */}
      {(!canViewDocuments || activeTab === "lookup") && (
        <div className="space-y-5">
          <SpotlightCard className="p-5 sm:p-6 print:hidden">
            <form onSubmit={handleSearchSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Search Exam Results by Roll Number
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Select Regulation, Department, Batch, Year, and Semester filters,
                    then enter a Roll Number.
                  </p>
                </div>
                {(searchRegId ||
                  searchDeptId ||
                  searchBatchId ||
                  searchYearVal ||
                  searchSemester ||
                  searchExamType) && (
                  <button
                    type="button"
                    onClick={resetSearchFilters}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Filters
                  </button>
                )}
              </div>

              {/* 5 requested hierarchy selectors + Exam Type */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Regulation
                  </label>
                  <StudioSelect
                    aria-label="Filter by Regulation"
                    value={searchRegId}
                    onChange={(e) => {
                      setSearchRegId(e.target.value);
                      setSearchDeptId("");
                      setSearchBatchId("");
                      setSearchYearVal("");
                    }}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">All Regulations</option>
                    {activeLookupRegs.map((reg) => (
                      <option key={reg.id} value={reg.id}>
                        {reg.name}
                      </option>
                    ))}
                  </StudioSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Department
                  </label>
                  <StudioSelect
                    aria-label="Filter by Department"
                    value={searchDeptId}
                    onChange={(e) => {
                      setSearchDeptId(e.target.value);
                      setSearchBatchId("");
                      setSearchYearVal("");
                    }}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">All Departments</option>
                    {lookupDepartments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Batch
                  </label>
                  <StudioSelect
                    aria-label="Filter by Batch"
                    value={searchBatchId}
                    onChange={(e) => {
                      setSearchBatchId(e.target.value);
                      setSearchYearVal("");
                    }}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">All Batches</option>
                    {lookupBatches.map((batch) => (
                      <option key={batch.id} value={batch.id}>
                        {batch.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Year
                  </label>
                  <StudioSelect
                    aria-label="Filter by Year"
                    value={searchYearVal}
                    onChange={(e) => setSearchYearVal(e.target.value)}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">All Years</option>
                    {lookupYears.map((yr) => (
                      <option key={yr.value} value={yr.value}>
                        {yr.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Semester
                  </label>
                  <StudioSelect
                    aria-label="Filter by Semester"
                    value={searchSemester}
                    onChange={(e) => setSearchSemester(e.target.value)}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">All Semesters</option>
                    {SEMESTER_OPTIONS.map((sem) => (
                      <option key={sem.number} value={String(sem.number)}>
                        {sem.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Exam Type
                  </label>
                  <StudioSelect
                    aria-label="Filter by Exam Type"
                    value={searchExamType}
                    onChange={(e) => setSearchExamType(e.target.value)}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">All Exam Types</option>
                    {EXAM_RESULT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>
              </div>

              {/* Roll Number Input + Submit */}
              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    required
                    value={rollNumberQuery}
                    onChange={(e) =>
                      setRollNumberQuery(e.target.value.toUpperCase())
                    }
                    placeholder="Enter Roll Number (e.g. 257R1A6701)"
                    aria-label="Roll Number"
                    className="w-full rounded-xl border border-line bg-bg-elev py-2.5 pl-10 pr-10 font-mono text-sm uppercase tracking-wide text-ink placeholder:normal-case placeholder:font-sans placeholder:tracking-normal placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                  {rollNumberQuery && (
                    <button
                      type="button"
                      onClick={() => setRollNumberQuery("")}
                      aria-label="Clear roll number"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={searching}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink shadow-sm transition hover:brightness-110 disabled:opacity-60"
                >
                  {searching ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Searching...
                    </>
                  ) : (
                    <>
                      <Search className="h-4 w-4" />
                      Get Results
                    </>
                  )}
                </button>
              </div>
            </form>
          </SpotlightCard>

          {searchError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
              {searchError}
            </div>
          )}

          {hasSearched && !searching && searchResults.length === 0 && !searchError && (
            <SpotlightCard className="p-8 text-center">
              <Award className="mx-auto h-9 w-9 text-ink-muted/70" />
              <h3 className="mt-3 text-sm font-semibold text-ink">
                No exam results found for roll number{" "}
                <span className="font-mono text-accent">{searchedRoll}</span>
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Verify the Roll Number spelling or broaden your Regulation,
                Department, Batch, Year, or Semester filter.
              </p>
              {(searchRegId ||
                searchDeptId ||
                searchBatchId ||
                searchYearVal ||
                searchSemester ||
                searchExamType) && (
                <button
                  type="button"
                  onClick={() => {
                    resetSearchFilters();
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-subtle px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Scope Filters &amp; Retry
                </button>
              )}
            </SpotlightCard>
          )}

          {searchResults.length > 0 && (
            <div className="space-y-4">
              {searchResults.map((match) => {
                const hierarchyParts = buildHierarchyLabels(match.resultBatch);
                return (
                  <SpotlightCard key={match.id} className="overflow-hidden p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-0.5 font-mono text-xs font-bold text-accent">
                            {match.rollNumber}
                          </span>
                          {match.studentName && (
                            <span className="text-base font-semibold text-ink">
                              {match.studentName}
                            </span>
                          )}
                          <span className="rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                            {formatExamResultTypeLabel(match.resultBatch.examType)}
                          </span>
                          {match.overallStatus && (
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${getStatusBadgeClasses(
                                match.overallStatus
                              )}`}
                            >
                              {match.overallStatus}
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-semibold text-ink">
                          {match.resultBatch.title}
                        </h3>

                        {hierarchyParts.length > 0 && (
                          <p className="text-xs text-ink-muted">
                            {hierarchyParts.join(" · ")}
                          </p>
                        )}
                        {match.resultBatch.description && (
                          <p className="text-xs text-ink-muted">
                            {match.resultBatch.description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        <UploadedAt
                          value={match.resultBatch.createdAt}
                          prefix="Published"
                          className="text-[11px] text-ink-muted"
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
                          {canUpload &&
                            Array.isArray(match.subjects) &&
                            match.subjects.some(
                              (s) =>
                                /^Column \d+$/i.test(s.subjectName) ||
                                !s.subjectCode
                            ) && (
                              <button
                                type="button"
                                onClick={() =>
                                  void openEditBatchById(
                                    match.resultBatch.id,
                                    batches.find(
                                      (b) => b.id === match.resultBatch.id
                                    )
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-accent/35 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent transition hover:bg-accent/20"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Fix Subject Codes / Re-parse
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-subtle px-2.5 py-1 text-xs font-medium text-ink-muted transition hover:text-ink"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Print Card
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Summary Metrics */}
                    {(match.sgpa ||
                      match.cgpa ||
                      match.totalMarks ||
                      match.percentage ||
                      match.overallGrade ||
                      match.remarks) && (
                      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                        {match.sgpa && (
                          <div className="rounded-xl border border-line bg-bg-subtle/60 px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                              SGPA
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold text-ink">
                              {match.sgpa}
                            </p>
                          </div>
                        )}
                        {match.cgpa && (
                          <div className="rounded-xl border border-line bg-bg-subtle/60 px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                              CGPA
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold text-ink">
                              {match.cgpa}
                            </p>
                          </div>
                        )}
                        {match.totalMarks && (
                          <div className="rounded-xl border border-line bg-bg-subtle/60 px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                              Total Marks
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold text-ink">
                              {match.totalMarks}
                              {match.maxMarks ? ` / ${match.maxMarks}` : ""}
                            </p>
                          </div>
                        )}
                        {match.percentage && (
                          <div className="rounded-xl border border-line bg-bg-subtle/60 px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                              Percentage
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold text-ink">
                              {match.percentage}
                            </p>
                          </div>
                        )}
                        {match.overallGrade && (
                          <div className="rounded-xl border border-line bg-bg-subtle/60 px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                              Grade
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold text-ink">
                              {match.overallGrade}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Subject Breakdown Table */}
                    {Array.isArray(match.subjects) && match.subjects.length > 0 && (
                      <div className="mt-4 overflow-x-auto rounded-xl border border-line">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="bg-bg-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                            <tr className="border-b border-line">
                              <th className="px-3 py-2">Subject Code</th>
                              <th className="px-3 py-2">Subject</th>
                              <th className="px-3 py-2">Internal</th>
                              <th className="px-3 py-2">External</th>
                              <th className="px-3 py-2">Total</th>
                              <th className="px-3 py-2">Grade</th>
                              <th className="px-3 py-2">Credits</th>
                              <th className="px-3 py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {match.subjects.map((sub, i) => (
                              <tr key={i} className="hover:bg-bg-subtle/40">
                                <td className="px-3 py-2 font-mono text-[11px] font-semibold text-accent">
                                  {sub.subjectCode || "—"}
                                </td>
                                <td className="px-3 py-2 font-medium text-ink">
                                  {sub.subjectName}
                                </td>
                                <td className="px-3 py-2 font-mono text-ink-muted">
                                  {sub.internalMarks ?? "—"}
                                </td>
                                <td className="px-3 py-2 font-mono text-ink-muted">
                                  {sub.externalMarks ?? "—"}
                                </td>
                                <td className="px-3 py-2 font-mono font-semibold text-ink">
                                  {sub.totalMarks
                                    ? `${sub.totalMarks}${sub.maxMarks ? `/${sub.maxMarks}` : ""}`
                                    : "—"}
                                </td>
                                <td className="px-3 py-2 font-mono font-semibold text-ink">
                                  {sub.grade ?? "—"}
                                </td>
                                <td className="px-3 py-2 font-mono text-ink-muted">
                                  {sub.credits ?? "—"}
                                </td>
                                <td className="px-3 py-2">
                                  {sub.status ? (
                                    <span
                                      className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${getStatusBadgeClasses(
                                        sub.status
                                      )}`}
                                    >
                                      {sub.status}
                                    </span>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {match.remarks && (
                      <p className="mt-3 text-xs text-ink-muted">
                        <span className="font-semibold text-ink">Remarks:</span>{" "}
                        {match.remarks}
                      </p>
                    )}
                  </SpotlightCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Faculty-Only Uploaded Result Documents List */}
      {canViewDocuments && activeTab === "documents" && (
        <div className="space-y-3">
          {batches.length === 0 ? (
            <SpotlightCard className="p-8 text-center">
              <FileSpreadsheet className="mx-auto h-9 w-9 text-ink-muted/70" />
              <h3 className="mt-3 text-sm font-semibold text-ink">
                No exam result documents uploaded yet
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Upload an Excel, CSV, Word, or PDF result sheet to publish
                searchable student roll-number results.
              </p>
            </SpotlightCard>
          ) : (
            batches.map((batch) => {
              const scopeParts = buildHierarchyLabels(batch);
              return (
                <SpotlightCard key={batch.id} className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-accent/25 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                          {formatExamResultTypeLabel(batch.examType)}
                        </span>
                        <span className="rounded-md border border-line bg-bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                          {batch.recordCount} student
                          {batch.recordCount === 1 ? "" : "s"}
                        </span>
                        <UploadedAt
                          value={batch.createdAt}
                          prefix="Uploaded"
                          className="text-[11px] text-ink-muted"
                        />
                      </div>

                      <h3 className="text-sm font-semibold text-ink">
                        {batch.title}
                      </h3>

                      {scopeParts.length > 0 && (
                        <p className="text-xs text-ink-muted">
                          {scopeParts.join(" · ")}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <FileText className="h-3.5 w-3.5" />
                          {batch.fileName} ({formatBytes(batch.fileSizeBytes)})
                        </span>
                        <span>
                          Uploaded by {batch.uploadedBy.name || batch.uploadedBy.email}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openEditBatchModal(batch)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-subtle px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        View / Edit Records
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          triggerBrowserDownload(batch.downloadUrl, batch.fileName)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-subtle px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Source
                      </button>

                      <button
                        type="button"
                        disabled={deletingBatchId === batch.id}
                        onClick={() => void handleDeleteBatch(batch)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        {deletingBatchId === batch.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Delete
                      </button>
                    </div>
                  </div>
                </SpotlightCard>
              );
            })
          )}
        </div>
      )}

      {/* Faculty Edit / Preview Records Modal */}
      {canViewDocuments && editingBatch && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-line bg-bg-elev p-5 shadow-2xl sm:p-6">
            <form onSubmit={handleSaveBatchEdit} className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Edit Published Result Sheet
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {editingBatch.fileName} ·{" "}
                    {buildHierarchyLabels(editingBatch).join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeEditBatchModal}
                  className="rounded-lg p-1 text-ink-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {editModalError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{editModalError}</span>
                </div>
              )}

              {editModalNotice && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{editModalNotice}</span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-ink-muted">
                    Title *
                  </label>
                  <input
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Exam Type
                  </label>
                  <StudioSelect
                    value={editExamType}
                    onChange={(e) =>
                      setEditExamType(e.target.value as ExamResultTypeValue)
                    }
                    className="mt-1 w-full text-xs"
                  >
                    {EXAM_RESULT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Semester
                  </label>
                  <StudioSelect
                    value={editSemester}
                    onChange={(e) => setEditSemester(e.target.value)}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">Unspecified</option>
                    {SEMESTER_OPTIONS.map((sem) => (
                      <option key={sem.number} value={String(sem.number)}>
                        {sem.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-ink-muted">
                    Notes / Description
                  </label>
                  <input
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {loadingBatchDetail ? (
                <div className="flex items-center gap-2 py-8 text-xs text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading extracted student records...
                </div>
              ) : (
                <div className="space-y-4">
                  <FileDropzone
                    file={editReplacementFile}
                    onFileSelect={(f) => void handleReplacementFileSelected(f)}
                    accept=".xlsx,.csv,.docx,.txt,.pdf"
                    allowedExtensions={
                      ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.EXAM_RESULT_DOCUMENT
                    }
                    maxUploadMb={maxUploadMb}
                    disabled={reparsingEditFile || savingBatchEdit}
                    label="Re-upload Document to Re-extract Results (.pdf, .xlsx, .csv, .docx)"
                  />
                  {reparsingEditFile && (
                    <div className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2 text-xs text-accent">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Re-extracting subjects, codes, and student results...
                    </div>
                  )}
                  {!reparsingEditFile &&
                    !loadingBatchDetail &&
                    editSubjectMappings.some(
                      (m) =>
                        !m.remove && /^Column\s+\d+$/i.test(m.subjectName.trim())
                    ) && (
                      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                        Some columns currently have generic names (
                        <span className="font-mono">Column 1</span>,{" "}
                        <span className="font-mono">Column 3</span>…). Re-upload
                        the PDF/Excel sheet above to auto-detect headers, or
                        match each column to a configured subject below and
                        click <span className="font-semibold">Save Changes</span>.
                      </div>
                    )}
                  {editSubjectMappings.length > 0 && (
                    <SubjectMappingPanel
                      title="Batch Subject Code & Name Mapping (Applies to All Students on Save)"
                      mappings={editSubjectMappings}
                      onChange={setEditSubjectMappings}
                      subjectCatalog={subjectCatalog}
                      departmentId={editingBatch.departmentId}
                      semesterNumber={
                        editSemester ? Number(editSemester) : null
                      }
                      sampleRecords={viewBatchRecords}
                    />
                  )}
                  <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      Indexed Student Results ({filteredBatchRecords.length})
                    </span>
                    <input
                      type="search"
                      value={batchRecordFilter}
                      onChange={(e) => setBatchRecordFilter(e.target.value)}
                      placeholder="Filter by Roll Number or Name..."
                      className="rounded-lg border border-line bg-bg-subtle px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div className="max-h-72 overflow-auto rounded-xl border border-line">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-bg-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                        <tr className="border-b border-line">
                          <th className="px-3 py-2">Roll Number</th>
                          <th className="px-3 py-2">Student Name</th>
                          <th className="px-3 py-2">Subjects</th>
                          <th className="px-3 py-2">SGPA</th>
                          <th className="px-3 py-2">CGPA</th>
                          <th className="px-3 py-2">Total / %</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {filteredBatchRecords.map((row) => (
                          <tr key={row.rollNumber} className="hover:bg-bg-subtle/40">
                            <td className="px-3 py-2 font-mono font-semibold text-ink">
                              {row.rollNumber}
                            </td>
                            <td className="px-3 py-2 text-ink">
                              {row.studentName ?? "—"}
                            </td>
                            <td className="px-3 py-2 text-ink-muted">
                              {row.subjects.length} subject
                              {row.subjects.length === 1 ? "" : "s"}
                            </td>
                            <td className="px-3 py-2 font-mono text-ink-muted">
                              {row.sgpa ?? "—"}
                            </td>
                            <td className="px-3 py-2 font-mono text-ink-muted">
                              {row.cgpa ?? "—"}
                            </td>
                            <td className="px-3 py-2 font-mono text-ink-muted">
                              {row.totalMarks ?? row.percentage ?? "—"}
                            </td>
                            <td className="px-3 py-2">
                              {row.overallStatus ? (
                                <span
                                  className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${getStatusBadgeClasses(
                                    row.overallStatus
                                  )}`}
                                >
                                  {row.overallStatus}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))}
                        {filteredBatchRecords.length === 0 && (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-4 py-6 text-center text-xs text-ink-muted"
                            >
                              No matching student records.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={closeEditBatchModal}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBatchEdit || loadingBatchDetail || reparsingEditFile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-ink shadow-sm transition hover:brightness-110 disabled:opacity-50"
                >
                  {savingBatchEdit ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface SubjectMappingPanelProps {
  title: string;
  mappings: ExamResultSubjectMapping[];
  onChange: React.Dispatch<React.SetStateAction<ExamResultSubjectMapping[]>>;
  subjectCatalog: OrgSubjectCatalogEntry[];
  departmentId: string | null;
  semesterNumber: number | null;
  sampleRecords?: readonly ParsedExamResultRow[];
}

function SubjectMappingPanel({
  title,
  mappings,
  onChange,
  subjectCatalog,
  departmentId,
  semesterNumber,
  sampleRecords,
}: SubjectMappingPanelProps) {
  const catalogOptions = useMemo(() => {
    const filtered = subjectCatalog.filter((entry) => {
      if (departmentId && entry.departmentId && entry.departmentId !== departmentId) {
        return false;
      }
      if (
        semesterNumber !== null &&
        entry.semesterNumber !== undefined &&
        entry.semesterNumber !== null &&
        entry.semesterNumber !== semesterNumber
      ) {
        return false;
      }
      return true;
    });
    return filtered.length > 0 ? filtered : subjectCatalog;
  }, [subjectCatalog, departmentId, semesterNumber]);

  const sampleValuesByKey = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!sampleRecords || sampleRecords.length === 0) return map;
    for (const row of sampleRecords.slice(0, 12)) {
      for (const sub of row.subjects ?? []) {
        const key = `${(sub.subjectCode ?? "").toLowerCase()}|${sub.subjectName.toLowerCase()}`;
        const val =
          sub.totalMarks ||
          sub.grade ||
          sub.internalMarks ||
          sub.externalMarks ||
          sub.status;
        if (!val) continue;
        const arr = map.get(key) ?? [];
        if (arr.length < 3 && !arr.includes(val)) {
          arr.push(val);
          map.set(key, arr);
        }
      }
    }
    return map;
  }, [sampleRecords]);

  const updateMapping = (
    idx: number,
    patch: Partial<ExamResultSubjectMapping>
  ) => {
    onChange((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-line bg-bg-subtle/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{title}</span>
        <span className="text-[11px] text-ink-muted">
          {mappings.filter((m) => !m.remove).length} active subject
          {mappings.filter((m) => !m.remove).length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="space-y-2">
        {mappings.map((mapping, idx) => {
          const isGenericColumn =
            !mapping.remove && /^Column\s+\d+$/i.test(mapping.subjectName.trim());
          const sampleVals = sampleValuesByKey.get(
            `${(mapping.fromSubjectCode ?? "").toLowerCase()}|${mapping.fromSubjectName.toLowerCase()}`
          );
          const matchedCatalogIdx = catalogOptions.findIndex((opt) => {
            const optCode = (opt.code ?? "").trim().toUpperCase();
            const mapCode = (mapping.subjectCode ?? "").trim().toUpperCase();
            if (optCode && mapCode && optCode === mapCode) {
              return true;
            }
            return (
              opt.name.trim().toLowerCase() ===
              mapping.subjectName.trim().toLowerCase()
            );
          });

          return (
            <div
              key={`${mapping.fromSubjectCode ?? ""}-${mapping.fromSubjectName}-${idx}`}
              className={`grid gap-2 rounded-lg border p-2 sm:grid-cols-12 sm:items-center ${
                mapping.remove
                  ? "border-rose-500/25 bg-rose-500/5 opacity-60"
                  : isGenericColumn
                    ? "border-amber-500/35 bg-amber-500/5"
                    : "border-line bg-bg-base/50"
              }`}
            >
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Subject Code
                </label>
                <input
                  disabled={Boolean(mapping.remove)}
                  value={mapping.subjectCode ?? ""}
                  onChange={(e) =>
                    updateMapping(idx, {
                      subjectCode: e.target.value.toUpperCase() || null,
                    })
                  }
                  placeholder="e.g. 25CS204ES"
                  className="mt-0.5 w-full rounded-lg border border-line bg-bg-subtle px-2.5 py-1.5 font-mono text-xs uppercase text-ink focus:border-accent focus:outline-none disabled:opacity-50"
                />
              </div>

              <div className="sm:col-span-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Subject Name
                    {sampleVals && sampleVals.length > 0 && (
                      <span className="ml-1.5 font-mono font-normal lowercase text-ink-muted/80">
                        ({sampleVals.join(", ")})
                      </span>
                    )}
                  </label>
                  {isGenericColumn && (
                    <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      Select subject →
                    </span>
                  )}
                </div>
                <input
                  disabled={Boolean(mapping.remove)}
                  value={mapping.subjectName}
                  onChange={(e) =>
                    updateMapping(idx, {
                      subjectName: e.target.value,
                    })
                  }
                  placeholder="e.g. Data Structures"
                  className="mt-0.5 w-full rounded-lg border border-line bg-bg-subtle px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-50"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Match Configured Subject
                </label>
                <StudioSelect
                  disabled={Boolean(mapping.remove) || catalogOptions.length === 0}
                  value={matchedCatalogIdx >= 0 ? String(matchedCatalogIdx) : ""}
                  onChange={(e) => {
                    const chosen = catalogOptions[Number(e.target.value)];
                    if (!chosen) return;
                    updateMapping(idx, {
                      subjectCode: chosen.code ?? null,
                      subjectName: chosen.name,
                    });
                  }}
                  className="mt-0.5 w-full text-xs"
                >
                  <option value="">
                    {catalogOptions.length > 0
                      ? `Detected: ${mapping.fromSubjectName}`
                      : "No semester subjects configured"}
                  </option>
                  {catalogOptions.map((opt, optIdx) => (
                    <option key={optIdx} value={String(optIdx)}>
                      {opt.code ? `${opt.code} · ` : ""}
                      {opt.name}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              <div className="flex items-end justify-end sm:col-span-1">
                <button
                  type="button"
                  onClick={() =>
                    updateMapping(idx, { remove: !mapping.remove })
                  }
                  title={mapping.remove ? "Restore subject column" : "Remove column"}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                    mapping.remove
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-300"
                  }`}
                >
                  {mapping.remove ? "Undo" : "Drop"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
