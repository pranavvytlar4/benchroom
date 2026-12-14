import { NextResponse } from "next/server";
import { verifyLocalStoragePayload } from "@/lib/tokens";
import {
  readLocalStorageObject,
  scanBufferForMalware,
  writeLocalStorageObject,
} from "@/server/storage";

export async function PUT(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const exp = Number(url.searchParams.get("exp") ?? "0");
  const sig = url.searchParams.get("sig") ?? "";

  if (!key || !exp || !sig || exp < Math.floor(Date.now() / 1000)) {
    return NextResponse.json({ error: "Expired or invalid upload URL" }, { status: 403 });
  }
  if (!verifyLocalStoragePayload(`PUT:${key}:${exp}`, sig)) {
    return NextResponse.json({ error: "Invalid upload signature" }, { status: 403 });
  }

  const buffer = Buffer.from(await request.arrayBuffer());
  const scan = await scanBufferForMalware(buffer);
  if (!scan.clean) {
    return NextResponse.json(
      { error: scan.reason || "File rejected by malware scanner" },
      { status: 422 }
    );
  }

  await writeLocalStorageObject(key, buffer);
  return NextResponse.json({ ok: true, key });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const exp = Number(url.searchParams.get("exp") ?? "0");
  const sig = url.searchParams.get("sig") ?? "";

  if (!key || !exp || !sig || exp < Math.floor(Date.now() / 1000)) {
    return NextResponse.json({ error: "Expired or invalid download URL" }, { status: 403 });
  }
  if (!verifyLocalStoragePayload(`GET:${key}:${exp}`, sig)) {
    return NextResponse.json({ error: "Invalid download signature" }, { status: 403 });
  }

  try {
    const buffer = await readLocalStorageObject(key);
    const rawFileName = key.split("/").pop() ?? "file";
    const fileName = rawFileName.replace(/^[0-9a-f]{16}-/i, "") || rawFileName;
    const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
    const forceDownload = url.searchParams.get("download") === "1";
    const contentType =
      ext === "pdf"
        ? "application/pdf"
        : ext === "pptx"
          ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          : ext === "ppt"
            ? "application/vnd.ms-powerpoint"
            : ext === "docx"
              ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              : ext === "zip"
                ? "application/zip"
                : ext === "png"
                  ? "image/png"
                  : ext === "jpg" || ext === "jpeg"
                    ? "image/jpeg"
                    : ext === "webp"
                      ? "image/webp"
                      : ext === "gif"
                        ? "image/gif"
                        : ext === "md" || ext === "txt"
                          ? "text/plain; charset=utf-8"
                          : "application/octet-stream";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${forceDownload ? "attachment" : "inline"}; filename="${fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
