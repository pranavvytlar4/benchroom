import {
  hasScopedPermission,
  isFacultyOrStaffRole,
  scopeCoversTarget,
  type MembershipAuthority,
  type ScopeHierarchy,
} from "@/lib/rbac";

export type ScheduleEntry = {
  id?: string;
  title: string;
  day?: string;
  period?: string;
  startIso?: string;
  endIso?: string;
  subjectName?: string;
  facultyName?: string;
  room?: string;
  syllabusLink?: string;
};

export type ScheduleDocumentMeta = {
  fileUrl: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadedAt?: string;
};

export type ParsedScheduleData = {
  entries: ScheduleEntry[];
  document: ScheduleDocumentMeta | null;
};

function isNonEmptyString(val: unknown): val is string {
  return typeof val === "string" && val.trim().length > 0;
}

/**
 * Extracts structured schedule rows and optional attached schedule document
 * metadata from Prisma's `Schedule.data` JSON column.
 */
export function parseScheduleData(raw: unknown): ParsedScheduleData {
  if (!raw || typeof raw !== "object") {
    return { entries: [], document: null };
  }

  const obj = raw as Record<string, unknown>;
  const rawEntries = Array.isArray(obj.entries) ? obj.entries : [];
  const entries: ScheduleEntry[] = rawEntries
    .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === "object"))
    .map((row) => ({
      ...(isNonEmptyString(row.id) ? { id: row.id } : {}),
      title: isNonEmptyString(row.title) ? row.title.trim() : "",
      ...(isNonEmptyString(row.day) ? { day: row.day } : {}),
      ...(isNonEmptyString(row.period) ? { period: row.period } : {}),
      ...(isNonEmptyString(row.startIso) ? { startIso: row.startIso } : {}),
      ...(isNonEmptyString(row.endIso) ? { endIso: row.endIso } : {}),
      ...(isNonEmptyString(row.subjectName) ? { subjectName: row.subjectName } : {}),
      ...(isNonEmptyString(row.facultyName) ? { facultyName: row.facultyName } : {}),
      ...(isNonEmptyString(row.room) ? { room: row.room } : {}),
      ...(isNonEmptyString(row.syllabusLink) ? { syllabusLink: row.syllabusLink } : {}),
    }))
    .filter((entry) => entry.title.length > 0);

  let document: ScheduleDocumentMeta | null = null;
  const rawDoc =
    obj.document && typeof obj.document === "object"
      ? (obj.document as Record<string, unknown>)
      : null;

  if (
    rawDoc &&
    isNonEmptyString(rawDoc.fileUrl) &&
    isNonEmptyString(rawDoc.fileName) &&
    typeof rawDoc.fileSizeBytes === "number" &&
    rawDoc.fileSizeBytes > 0
  ) {
    document = {
      fileUrl: rawDoc.fileUrl.trim(),
      fileName: rawDoc.fileName.trim(),
      mimeType: isNonEmptyString(rawDoc.mimeType)
        ? rawDoc.mimeType.trim()
        : "application/octet-stream",
      fileSizeBytes: rawDoc.fileSizeBytes,
      ...(isNonEmptyString(rawDoc.uploadedAt)
        ? { uploadedAt: rawDoc.uploadedAt.trim() }
        : {}),
    };
  }

  return { entries, document };
}

/**
 * Serializes schedule entries and optional attached schedule document into `Schedule.data`.
 */
export function serializeScheduleData(
  entries: ReadonlyArray<ScheduleEntry>,
  document?: ScheduleDocumentMeta | null
) {
  return {
    entries: entries.map((e, i) => ({
      ...e,
      id: e.id || `entry-${i + 1}`,
      title: e.title.trim(),
    })),
    ...(document ? { document } : {}),
  };
}

/**
 * Checks whether a member may create, edit, or delete schedules/schedule documents.
 * Students and CRs are strictly view-only.
 */
export function canManageScheduleRecord(params: {
  roleName: string;
  authority: MembershipAuthority;
  target: ScopeHierarchy;
  userId?: string;
  createdById?: string;
}): boolean {
  if (!isFacultyOrStaffRole(params.roleName, params.authority.permissions)) {
    return false;
  }

  if (
    hasScopedPermission(params.authority, "MANAGE_SCHEDULES", params.target) ||
    hasScopedPermission(params.authority, "DELETE_OTHERS_CONTENT", params.target)
  ) {
    return true;
  }

  return Boolean(
    params.userId &&
      params.createdById &&
      params.userId === params.createdById &&
      scopeCoversTarget(params.authority, params.target)
  );
}
