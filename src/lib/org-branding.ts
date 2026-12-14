export type OrgBrandingAssetKind = "logo" | "banner";

export const ORG_IMAGE_ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif";

/**
 * Normalizes an image URL input from forms while preserving internal local:// and s3:// keys.
 */
export function normalizeOptionalImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("local://") ||
    trimmed.startsWith("s3://")
  ) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * Validates that an organization logo or banner URL is either empty,
 * a valid HTTP(S) URL, or an uploaded object key owned by that organization.
 */
export function isValidOrgBrandingUrl(
  organizationId: string,
  raw: string | null | undefined
): boolean {
  if (raw === null || raw === undefined) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;

  if (
    organizationId &&
    (trimmed.startsWith(`local://orgs/${organizationId}/`) ||
      trimmed.startsWith(`s3://orgs/${organizationId}/`))
  ) {
    const rest = trimmed.includes("://") ? trimmed.split("://")[1] ?? "" : "";
    return !rest.includes("..") && rest.length > `orgs/${organizationId}/`.length;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Converts a stored organization asset reference into a browser-renderable URL.
 * Stored local:// / s3:// keys are routed through the branding asset endpoint
 * with a deterministic cache-busting tag derived from the object key itself.
 */
export function resolveOrgBrandingDisplayUrl(
  organizationId: string,
  storedUrl: string | null | undefined,
  kind: OrgBrandingAssetKind
): string | null {
  const trimmed = storedUrl?.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith("local://") ||
    trimmed.startsWith("s3://")
  ) {
    const fileSegment = trimmed.split("/").pop() ?? "asset";
    const versionTag = fileSegment.split("-")[0] || "1";
    return `/api/org/${encodeURIComponent(organizationId)}/branding/${kind}?v=${encodeURIComponent(versionTag)}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Infers an image MIME type from a stored key or filename for safe inline serving.
 */
export function inferImageContentTypeFromName(fileName: string): string {
  const lower = fileName.trim().toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() ?? "" : "";
  switch (ext) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    default:
      return "application/octet-stream";
  }
}

export function getOrgMonogram(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "OR";
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}
