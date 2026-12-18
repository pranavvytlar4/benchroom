export type ContentKind = "NOTE" | "DOCUMENT" | "PPT";
export type UploadKind =
  | ContentKind
  | "PROJECT_FILE"
  | "PROJECT_PPT"
  | "PROJECT_REPORT"
  | "SCHEDULE_DOCUMENT"
  | "EXAM_RESULT_DOCUMENT"
  | "ORG_LOGO"
  | "ORG_BANNER";

export const ORG_IMAGE_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
] as const;

export const ALLOWED_EXTENSIONS_BY_TYPE: Record<ContentKind, readonly string[]> = {
  NOTE: ["pdf", "docx", "md", "png", "jpg", "jpeg", "webp"],
  DOCUMENT: ["pdf", "docx", "xlsx", "txt"],
  PPT: ["ppt", "pptx", "pdf"],
};

export const ALLOWED_EXTENSIONS_BY_UPLOAD_KIND: Record<
  UploadKind,
  readonly string[]
> = {
  ...ALLOWED_EXTENSIONS_BY_TYPE,
  PROJECT_FILE: ["zip", "pdf", "docx", "ppt", "pptx", "txt", "md"],
  PROJECT_PPT: ["ppt", "pptx", "pdf"],
  PROJECT_REPORT: ["pdf", "docx", "txt", "md"],
  SCHEDULE_DOCUMENT: [
    "pdf",
    "docx",
    "xlsx",
    "ppt",
    "pptx",
    "png",
    "jpg",
    "jpeg",
    "webp",
    "txt",
  ],
  EXAM_RESULT_DOCUMENT: ["pdf", "xlsx", "csv", "docx", "txt"],
  ORG_LOGO: ORG_IMAGE_EXTENSIONS,
  ORG_BANNER: ORG_IMAGE_EXTENSIONS,
};

export const ALLOWED_MIME_PREFIXES_OR_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/csv",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed",
  "application/x-zip",
  "multipart/x-zip",
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "file";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "file";
}

export function getFileExtension(fileName: string): string {
  const parts = fileName.trim().toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

export function validateContentUpload(params: {
  contentType: UploadKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  maxUploadMb: number;
}): { valid: true } | { valid: false; error: string } {
  const maxBytes = params.maxUploadMb * 1024 * 1024;
  if (params.sizeBytes <= 0) {
    return { valid: false, error: "File cannot be empty." };
  }
  if (params.sizeBytes > maxBytes) {
    return {
      valid: false,
      error: `File exceeds the ${params.maxUploadMb} MB organization limit.`,
    };
  }

  const ext = getFileExtension(params.fileName);
  const allowedExts = ALLOWED_EXTENSIONS_BY_UPLOAD_KIND[params.contentType];
  if (!ext || !allowedExts.includes(ext)) {
    return {
      valid: false,
      error: `File type .${ext || "unknown"} is not allowed for ${params.contentType}. Allowed: ${allowedExts.join(", ")}.`,
    };
  }

  const normalizedMime = params.mimeType.toLowerCase().split(";")[0].trim();
  if (
    normalizedMime &&
    normalizedMime !== "application/octet-stream" &&
    !ALLOWED_MIME_PREFIXES_OR_TYPES.has(normalizedMime)
  ) {
    return {
      valid: false,
      error: `MIME type "${normalizedMime}" is not permitted.`,
    };
  }

  return { valid: true };
}

export function isValidOrgStorageUrl(orgId: string, rawUrl: string): boolean {
  if (!rawUrl || rawUrl.includes("..")) {
    return false;
  }
  return (
    rawUrl.startsWith(`local://orgs/${orgId}/`) ||
    rawUrl.startsWith(`s3://orgs/${orgId}/`)
  );
}

/**
 * Validates that a repository link is a valid GitHub repo URL (https://github.com/owner/repo).
 */
export function isValidGithubUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== "github.com" && host !== "www.github.com") {
      return false;
    }
    const segments = parsed.pathname.split("/").filter(Boolean);
    return segments.length >= 2;
  } catch {
    return false;
  }
}

/**
 * Builds a direct GitHub source ZIP download URL for a valid repository link.
 */
export function getGithubZipDownloadUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !isValidGithubUrl(rawUrl)) {
    return null;
  }
  const parsed = new URL(rawUrl.trim());
  const segments = parsed.pathname.split("/").filter(Boolean);
  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");
  if (!owner || !repo) return null;
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/archive/HEAD.zip`;
}
