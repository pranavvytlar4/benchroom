import type { UploadKind } from "@/lib/upload-rules";

export interface UploadedFileMetadata {
  fileUrl: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

/**
 * Requests a scoped presigned upload URL and streams the selected file directly
 * to local or S3-compatible storage.
 */
export async function uploadOrgFile(params: {
  organizationId: string;
  contentType: UploadKind;
  file: File;
  nodeLevel?: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
  nodeId?: string | null;
}): Promise<UploadedFileMetadata> {
  const mimeType = params.file.type || "application/octet-stream";
  const presignRes = await fetch(
    `/api/org/${params.organizationId}/uploads/presign`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contentType: params.contentType,
        fileName: params.file.name,
        mimeType,
        sizeBytes: params.file.size,
        nodeLevel: params.nodeLevel ?? (params.nodeId ? "SECTION" : "ORG"),
        nodeId: params.nodeId ?? params.organizationId,
      }),
    }
  );
  const presignJson = await presignRes.json();
  if (!presignRes.ok) {
    throw new Error(presignJson.error || "Upload validation failed.");
  }

  const putRes = await fetch(presignJson.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: params.file,
  });
  if (!putRes.ok) {
    const errJson = await putRes.json().catch(() => ({}));
    throw new Error(errJson.error || "File upload failed.");
  }

  return {
    fileUrl: presignJson.fileUrl as string,
    fileName: params.file.name,
    mimeType,
    fileSizeBytes: params.file.size,
  };
}

/**
 * Triggers a browser file download from an already-resolved download endpoint response.
 */
export function triggerBrowserDownload(
  downloadUrl: string,
  fileName: string,
  newTab = false
) {
  const anchor = document.createElement("a");
  anchor.href = downloadUrl;
  anchor.download = fileName;
  anchor.rel = "noopener noreferrer";
  if (newTab) {
    anchor.target = "_blank";
  }
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
