import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sanitizeFileName } from "@/lib/upload-rules";
import { signLocalStoragePayload } from "@/lib/tokens";

const LOCAL_UPLOAD_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), "benchroom-uploads")
  : path.join(process.cwd(), ".uploads");

function hasS3Config(): boolean {
  return Boolean(
    process.env.STORAGE_ENDPOINT?.trim() &&
      process.env.STORAGE_BUCKET?.trim() &&
      process.env.STORAGE_ACCESS_KEY_ID?.trim() &&
      process.env.STORAGE_SECRET_ACCESS_KEY?.trim()
  );
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function createS3PresignedUrl(params: {
  method: "PUT" | "GET";
  objectKey: string;
  expiresInSeconds: number;
  contentType?: string;
}): string {
  const endpoint = process.env.STORAGE_ENDPOINT!.replace(/\/+$/, "");
  const bucket = process.env.STORAGE_BUCKET!;
  const region = process.env.STORAGE_REGION || "auto";
  const accessKeyId = process.env.STORAGE_ACCESS_KEY_ID!;
  const secretAccessKey = process.env.STORAGE_SECRET_ACCESS_KEY!;

  const parsedEndpoint = new URL(endpoint);
  const host = parsedEndpoint.host;
  const basePath = parsedEndpoint.pathname.replace(/\/+$/, "");
  const canonicalUri = `${basePath}/${bucket}/${params.objectKey
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;

  const signedHeaders = params.contentType ? "content-type;host" : "host";
  const canonicalHeaders = params.contentType
    ? `content-type:${params.contentType}\nhost:${host}\n`
    : `host:${host}\n`;

  const queryParams = new URLSearchParams({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${credentialScope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(params.expiresInSeconds),
    "X-Amz-SignedHeaders": signedHeaders,
  });

  // Sort query params by key per AWS SigV4 spec
  const sortedEntries = [...queryParams.entries()].sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  const canonicalQuery = sortedEntries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");

  return `${parsedEndpoint.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function buildStorageObjectKey(
  organizationId: string,
  fileName: string
): string {
  const safeName = sanitizeFileName(fileName);
  const id = crypto.randomBytes(8).toString("hex");
  return `orgs/${organizationId}/${id}-${safeName}`;
}

export function createPresignedUploadTarget(params: {
  objectKey: string;
  mimeType: string;
  expiresInSeconds?: number;
}) {
  const expiresInSeconds = params.expiresInSeconds ?? 300;
  if (hasS3Config()) {
    return {
      provider: "s3" as const,
      uploadUrl: createS3PresignedUrl({
        method: "PUT",
        objectKey: params.objectKey,
        expiresInSeconds,
        contentType: params.mimeType,
      }),
      fileUrl: `s3://${params.objectKey}`,
    };
  }

  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const sig = signLocalStoragePayload(`PUT:${params.objectKey}:${exp}`);
  const uploadUrl = `/api/storage/local?key=${encodeURIComponent(
    params.objectKey
  )}&exp=${exp}&sig=${encodeURIComponent(sig)}`;

  return {
    provider: "local" as const,
    uploadUrl,
    fileUrl: `local://${params.objectKey}`,
  };
}

export function resolveDownloadUrl(
  fileUrl: string,
  expiresInSeconds = 300,
  asAttachment = false
): string {
  if (fileUrl.startsWith("s3://")) {
    const key = fileUrl.slice("s3://".length);
    if (hasS3Config()) {
      return createS3PresignedUrl({
        method: "GET",
        objectKey: key,
        expiresInSeconds,
      });
    }
  }
  if (fileUrl.startsWith("local://")) {
    const key = fileUrl.slice("local://".length);
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = signLocalStoragePayload(`GET:${key}:${exp}`);
    return `/api/storage/local?key=${encodeURIComponent(
      key
    )}&exp=${exp}&sig=${encodeURIComponent(sig)}${asAttachment ? "&download=1" : ""}`;
  }
  return fileUrl;
}

export async function readStoredFileBuffer(fileUrl: string): Promise<Buffer> {
  if (fileUrl.startsWith("local://")) {
    return readLocalStorageObject(fileUrl.slice("local://".length));
  }
  if (fileUrl.startsWith("s3://") && hasS3Config()) {
    const signed = createS3PresignedUrl({
      method: "GET",
      objectKey: fileUrl.slice("s3://".length),
      expiresInSeconds: 60,
    });
    const res = await fetch(signed);
    if (!res.ok) {
      throw new Error(`Unable to fetch S3 file (${res.status}).`);
    }
    return Buffer.from(await res.arrayBuffer());
  }
  if (fileUrl.startsWith("https://") || fileUrl.startsWith("http://")) {
    const res = await fetch(fileUrl);
    if (!res.ok) {
      throw new Error(`Unable to fetch remote file (${res.status}).`);
    }
    return Buffer.from(await res.arrayBuffer());
  }
  throw new Error("Unsupported storage scheme.");
}

export async function writeLocalStorageObject(
  objectKey: string,
  buffer: Buffer
) {
  const resolved = path.resolve(LOCAL_UPLOAD_DIR, objectKey);
  if (!resolved.startsWith(LOCAL_UPLOAD_DIR)) {
    throw new Error("Invalid object key path");
  }
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  await fs.writeFile(resolved, buffer);
}

export async function readLocalStorageObject(objectKey: string) {
  const resolved = path.resolve(LOCAL_UPLOAD_DIR, objectKey);
  if (!resolved.startsWith(LOCAL_UPLOAD_DIR)) {
    throw new Error("Invalid object key path");
  }
  return fs.readFile(resolved);
}

/**
 * Pluggable virus-scan hook executed on uploaded payloads.
 * Rejects EICAR test signatures and leaves an integration seam for ClamAV/Cloudflare scanner.
 */
export async function scanBufferForMalware(
  buffer: Buffer
): Promise<{ clean: boolean; reason?: string }> {
  const eicarSignature =
    "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
  if (buffer.includes(eicarSignature)) {
    return { clean: false, reason: "EICAR malware test signature detected." };
  }
  return { clean: true };
}
