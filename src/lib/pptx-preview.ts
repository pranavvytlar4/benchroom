import zlib from "node:zlib";

export interface PptxSlidePreview {
  slideNumber: number;
  title: string;
  lines: string[];
  notes: string | null;
}

const MAX_ARCHIVE_BYTES = 60 * 1024 * 1024;
const MAX_ENTRIES = 600;
const MAX_XML_ENTRY_BYTES = 2 * 1024 * 1024;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function extractParagraphsFromXmlFragment(xml: string): string[] {
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? [];
  for (const pXml of pMatches) {
    const runs: string[] = [];
    const tRegex = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g;
    let match: RegExpExecArray | null = null;
    while ((match = tRegex.exec(pXml)) !== null) {
      runs.push(decodeXmlEntities(match[1]));
    }
    const line = runs.join("").replace(/\s+/g, " ").trim();
    if (line) {
      paragraphs.push(line);
    }
  }
  return paragraphs;
}

function parseSlideXml(slideXml: string): { title: string; lines: string[] } {
  const shapeRegex = /<p:sp\b[\s\S]*?<\/p:sp>/g;
  let title = "";
  const bodyLines: string[] = [];

  const shapes = slideXml.match(shapeRegex) ?? [];
  for (const sp of shapes) {
    const paragraphs = extractParagraphsFromXmlFragment(sp);
    if (paragraphs.length === 0) continue;

    const isTitleShape =
      /<p:ph\b[^>]*\btype="(?:title|ctrTitle)"/i.test(sp) ||
      /<p:cNvPr\b[^>]*\bname="Title/i.test(sp);

    if (isTitleShape && !title) {
      title = paragraphs.join(" ");
    } else {
      bodyLines.push(...paragraphs);
    }
  }

  if (!title && shapes.length === 0) {
    const fallback = extractParagraphsFromXmlFragment(slideXml);
    if (fallback.length > 0) {
      title = fallback[0];
      bodyLines.push(...fallback.slice(1));
    }
  } else if (!title && bodyLines.length > 0) {
    title = bodyLines[0];
    bodyLines.shift();
  }

  return {
    title: title || "Untitled Slide",
    lines: bodyLines,
  };
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

function readZipXmlEntries(
  buffer: Buffer,
  namePattern: RegExp
): Map<string, string> {
  if (buffer.length > MAX_ARCHIVE_BYTES) {
    throw new Error("PPTX archive exceeds maximum preview size.");
  }

  const eocdOffset = findEndOfCentralDirectory(buffer);
  if (eocdOffset < 0) {
    throw new Error("Invalid PPTX archive header.");
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (totalEntries > MAX_ENTRIES || centralDirOffset >= buffer.length) {
    throw new Error("Unsupported PPTX archive structure.");
  }

  const out = new Map<string, string>();
  let cursor = centralDirOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      break;
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const fileName = buffer.toString("utf8", nameStart, nameStart + nameLen);
    cursor = nameStart + nameLen + extraLen + commentLen;

    if (!namePattern.test(fileName)) {
      continue;
    }
    if (
      uncompressedSize > MAX_XML_ENTRY_BYTES ||
      compressedSize > MAX_XML_ENTRY_BYTES ||
      localHeaderOffset + 30 > buffer.length
    ) {
      continue;
    }
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      continue;
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      continue;
    }

    const rawSlice = buffer.subarray(dataStart, dataEnd);
    let contentBuf: Buffer;
    if (compressionMethod === 0) {
      contentBuf = rawSlice;
    } else if (compressionMethod === 8) {
      contentBuf = zlib.inflateRawSync(rawSlice, {
        maxOutputLength: MAX_XML_ENTRY_BYTES,
      });
    } else {
      continue;
    }

    out.set(fileName, contentBuf.toString("utf8"));
  }

  return out;
}

/**
 * Extracts slide titles, bullet text, and speaker notes from a `.pptx` buffer
 * so PPTs can be previewed cleanly in-browser without external viewers.
 */
export function extractPptxSlides(buffer: Buffer): PptxSlidePreview[] {
  const entries = readZipXmlEntries(
    buffer,
    /^ppt\/(?:slides\/slide|notesSlides\/notesSlide)\d+\.xml$/
  );

  const notesByNumber = new Map<number, string>();
  const slides: Array<{ slideNumber: number; title: string; lines: string[] }> = [];

  for (const [name, xml] of entries.entries()) {
    const notesMatch = /^ppt\/notesSlides\/notesSlide(\d+)\.xml$/.exec(name);
    if (notesMatch) {
      const num = Number.parseInt(notesMatch[1], 10);
      const noteText = extractParagraphsFromXmlFragment(xml)
        .filter((line) => !/^\d+$/.test(line))
        .join("\n");
      if (noteText) {
        notesByNumber.set(num, noteText);
      }
      continue;
    }

    const slideMatch = /^ppt\/slides\/slide(\d+)\.xml$/.exec(name);
    if (slideMatch) {
      const slideNumber = Number.parseInt(slideMatch[1], 10);
      const parsed = parseSlideXml(xml);
      slides.push({
        slideNumber,
        title: parsed.title,
        lines: parsed.lines,
      });
    }
  }

  slides.sort((a, b) => a.slideNumber - b.slideNumber);
  return slides.map((s) => ({
    ...s,
    notes: notesByNumber.get(s.slideNumber) ?? null,
  }));
}
