import zlib from "node:zlib";
import JSZip from "jszip";
import {
  parseExamResultCsv,
  parseExamResultMatrix,
  parseExamResultPlainText,
  type ExamResultParseOutput,
} from "@/lib/exam-results";
import { getFileExtension } from "@/lib/upload-rules";

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function columnRefToIndex(cellRef: string): number {
  const lettersMatch = /^[A-Z]+/i.exec(cellRef.trim());
  if (!lettersMatch) {
    return 0;
  }
  const letters = lettersMatch[0].toUpperCase();
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, index - 1);
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siMatches = xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) ?? [];
  for (const si of siMatches) {
    const parts: string[] = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let m: RegExpExecArray | null;
    while ((m = tRegex.exec(si)) !== null) {
      parts.push(decodeXmlEntities(m[1]));
    }
    strings.push(parts.join(""));
  }
  return strings;
}

function parseWorksheetMatrix(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowContent = rowMatch[1];
    const rowCells: string[] = [];
    let fallbackCol = 0;

    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2];
      const refMatch = /\br="([A-Z]+\d+)"/i.exec(attrs);
      const colIdx = refMatch ? columnRefToIndex(refMatch[1]) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : "";

      let text = "";
      if (cellType === "inlineStr") {
        const inlineParts: string[] = [];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(inner)) !== null) {
          inlineParts.push(decodeXmlEntities(tMatch[1]));
        }
        text = inlineParts.join("");
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        const rawValue = vMatch ? decodeXmlEntities(vMatch[1]) : "";
        if (cellType === "s" && rawValue !== "") {
          const idx = Number.parseInt(rawValue, 10);
          text = Number.isFinite(idx) ? sharedStrings[idx] ?? "" : "";
        } else {
          text = rawValue;
        }
      }

      while (rowCells.length <= colIdx) {
        rowCells.push("");
      }
      rowCells[colIdx] = text;
    }

    if (rowCells.some((cell) => cell.trim().length > 0)) {
      rows.push(rowCells);
    }
  }

  return rows;
}

async function parseXlsxExamResults(buffer: Buffer): Promise<ExamResultParseOutput> {
  const zip = await JSZip.loadAsync(buffer);
  const sharedStringsFile = zip.file("xl/sharedStrings.xml");
  const sharedStrings = sharedStringsFile
    ? parseSharedStrings(await sharedStringsFile.async("string"))
    : [];

  const sheetPaths = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (sheetPaths.length === 0) {
    return {
      records: [],
      warnings: ["No worksheets found in the uploaded Excel file."],
      detectedFormat: "none",
    };
  }

  let bestOutput: ExamResultParseOutput = {
    records: [],
    warnings: ["No exam result records detected in Excel worksheets."],
    detectedFormat: "none",
  };

  for (const sheetPath of sheetPaths) {
    const file = zip.file(sheetPath);
    if (!file) continue;
    const xml = await file.async("string");
    const matrix = parseWorksheetMatrix(xml, sharedStrings);
    const parsed = parseExamResultMatrix(matrix);
    if (parsed.records.length > bestOutput.records.length) {
      bestOutput = parsed;
    }
  }

  return bestOutput;
}

function extractParagraphText(xmlFragment: string): string {
  const chunks: string[] = [];
  const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
  let match: RegExpExecArray | null;
  while ((match = tRegex.exec(xmlFragment)) !== null) {
    if (match[1] !== undefined) {
      chunks.push(decodeXmlEntities(match[1]));
    } else if (match[0].startsWith("<w:tab")) {
      chunks.push("\t");
    } else {
      chunks.push(" ");
    }
  }
  return chunks.join("").trim();
}

async function parseDocxExamResults(buffer: Buffer): Promise<ExamResultParseOutput> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    return {
      records: [],
      warnings: ["Invalid Word document: missing word/document.xml."],
      detectedFormat: "none",
    };
  }

  const xml = await docFile.async("string");
  const tableRegex = /<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>/g;
  let bestOutput: ExamResultParseOutput = {
    records: [],
    warnings: [],
    detectedFormat: "none",
  };

  let tblMatch: RegExpExecArray | null;
  while ((tblMatch = tableRegex.exec(xml)) !== null) {
    const matrix: string[][] = [];
    const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
    let trMatch: RegExpExecArray | null;
    while ((trMatch = trRegex.exec(tblMatch[1])) !== null) {
      const rowCells: string[] = [];
      const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
      let tcMatch: RegExpExecArray | null;
      while ((tcMatch = tcRegex.exec(trMatch[1])) !== null) {
        const paraTexts: string[] = [];
        const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
        let pMatch: RegExpExecArray | null;
        while ((pMatch = pRegex.exec(tcMatch[1])) !== null) {
          const text = extractParagraphText(pMatch[1]);
          if (text) paraTexts.push(text);
        }
        rowCells.push(paraTexts.join(" "));
      }
      if (rowCells.some((c) => c.trim().length > 0)) {
        matrix.push(rowCells);
      }
    }

    if (matrix.length > 0) {
      const parsed = parseExamResultMatrix(matrix);
      if (parsed.records.length > bestOutput.records.length) {
        bestOutput = parsed;
      }
    }
  }

  if (bestOutput.records.length > 0) {
    return bestOutput;
  }

  // Fallback to paragraph lines if tables were not structured
  const paragraphs: string[] = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(xml)) !== null) {
    const line = extractParagraphText(pMatch[1]);
    if (line) paragraphs.push(line);
  }
  return parseExamResultPlainText(paragraphs.join("\n"));
}

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    i += 1;
    switch (next) {
      case "n":
        out += "\n";
        break;
      case "r":
        out += "\r";
        break;
      case "t":
        out += "\t";
        break;
      case "b":
        out += "\b";
        break;
      case "f":
        out += "\f";
        break;
      case "(":
      case ")":
      case "\\":
        out += next;
        break;
      case "\r":
        if (raw[i + 1] === "\n") i += 1;
        break;
      case "\n":
        break;
      default: {
        if (/[0-7]/.test(next)) {
          let oct = next;
          for (let j = 0; j < 2 && /[0-7]/.test(raw[i + 1] ?? ""); j += 1) {
            oct += raw[i + 1];
            i += 1;
          }
          out += String.fromCharCode(parseInt(oct, 8));
        } else {
          out += next;
        }
      }
    }
  }
  return out;
}

function decodePdfHexString(
  hexRaw: string,
  cmap: Map<string, string>
): string {
  const hex = hexRaw.replace(/[^0-9A-Fa-f]/g, "");
  if (!hex) return "";
  if (cmap.size > 0) {
    let mapped = "";
    const step = hex.length % 4 === 0 ? 4 : 2;
    let allMapped = true;
    for (let i = 0; i < hex.length; i += step) {
      const code = hex.slice(i, i + step).toUpperCase();
      const hit = cmap.get(code);
      if (hit !== undefined) {
        mapped += hit;
      } else {
        allMapped = false;
        break;
      }
    }
    if (allMapped && mapped) {
      return mapped;
    }
  }

  const bytes: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2), 16));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let utf16 = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      utf16 += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return utf16;
  }
  return Buffer.from(bytes)
    .toString("latin1")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function decodeUnicodeHexTarget(dstHex: string): string {
  let out = "";
  for (let i = 0; i + 3 < dstHex.length; i += 4) {
    const cp = parseInt(dstHex.slice(i, i + 4), 16);
    if (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff) {
      out += String.fromCodePoint(cp);
    }
  }
  return out;
}

function parseToUnicodeCMap(content: string, cmap: Map<string, string>): void {
  if (!content.includes("beginbfchar") && !content.includes("beginbfrange")) {
    return;
  }
  const bfCharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let block: RegExpExecArray | null;
  while ((block = bfCharRegex.exec(content)) !== null) {
    const pairRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pair: RegExpExecArray | null;
    while ((pair = pairRegex.exec(block[1])) !== null) {
      const src = pair[1].toUpperCase();
      const out = decodeUnicodeHexTarget(pair[2]);
      if (out) cmap.set(src, out);
    }
  }

  const bfRangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((block = bfRangeRegex.exec(content)) !== null) {
    // Form 1: <start> <end> [<dst1> <dst2> ...] — strip matched array blocks before Form 2
    const arrayRangeRegex =
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g;
    const remainder = block[1].replace(
      arrayRangeRegex,
      (_, startHex: string, endHex: string, innerArray: string) => {
        const start = parseInt(startHex, 16);
        const end = parseInt(endHex, 16);
        const padLen = startHex.length;
        const targets = innerArray.match(/<([0-9A-Fa-f]+)>/g) ?? [];
        const limit = Math.min(targets.length, end - start + 1, 512);
        for (let i = 0; i < limit; i += 1) {
          const key = (start + i)
            .toString(16)
            .toUpperCase()
            .padStart(padLen, "0");
          const out = decodeUnicodeHexTarget(targets[i].slice(1, -1));
          if (out) cmap.set(key, out);
        }
        return "";
      }
    );

    // Form 2: <start> <end> <dstStart>
    const lineRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let m: RegExpExecArray | null;
    while ((m = lineRegex.exec(remainder)) !== null) {
      const start = parseInt(m[1], 16);
      const end = parseInt(m[2], 16);
      let dstStart = parseInt(m[3], 16);
      if (
        !Number.isSafeInteger(dstStart) ||
        dstStart < 0 ||
        dstStart > 0x10ffff
      ) {
        continue;
      }
      const padLen = m[1].length;
      const limit = Math.min(end, start + 512);
      for (let code = start; code <= limit && dstStart <= 0x10ffff; code += 1) {
        const key = code.toString(16).toUpperCase().padStart(padLen, "0");
        cmap.set(key, String.fromCodePoint(dstStart));
        dstStart += 1;
      }
    }
  }
}

type PdfSpan = {
  x: number;
  y: number;
  text: string;
};

function decodePdfStreamBytes(streamRaw: string, dictSlice: string): string {
  if (/\/DCTDecode|\/JPXDecode|\/CCITTFaxDecode|\/JBIG2Decode/i.test(dictSlice)) {
    return "";
  }
  if (!/\/FlateDecode/i.test(dictSlice)) {
    return streamRaw;
  }

  const variants = [
    Buffer.from(streamRaw, "latin1"),
    Buffer.from(streamRaw.replace(/\r?\n$/, ""), "latin1"),
  ];
  for (const bytes of variants) {
    try {
      return zlib.inflateSync(bytes).toString("latin1");
    } catch {
      try {
        return zlib.inflateRawSync(bytes).toString("latin1");
      } catch {
        // try next variant
      }
    }
  }
  return "";
}

function reconstructVisualRowsFromSpans(spans: PdfSpan[]): string[] {
  if (spans.length === 0) return [];

  // Bucket spans into visual horizontal rows using a 2.8pt vertical tolerance
  const buckets: { y: number; spans: PdfSpan[] }[] = [];
  for (const span of spans) {
    const clean = span.text.replace(/[\r\n\t\x00]+/g, "  ").trim();
    if (!clean) continue;

    let matchBucket = buckets.find((b) => Math.abs(b.y - span.y) <= 2.8);
    if (!matchBucket) {
      matchBucket = { y: span.y, spans: [] };
      buckets.push(matchBucket);
    }
    matchBucket.spans.push({ x: span.x, y: span.y, text: clean });
  }

  // Top-to-bottom in PDF coordinates means descending Y
  buckets.sort((a, b) => b.y - a.y);

  const lines: string[] = [];
  for (const bucket of buckets) {
    bucket.spans.sort((a, b) => a.x - b.x);
    let line = "";
    let prevEndX: number | null = null;
    for (const s of bucket.spans) {
      if (!line) {
        line = s.text;
      } else if (prevEndX !== null) {
        const gap = s.x - prevEndX;
        line += gap > 8 ? `  ${s.text}` : gap > 1.5 ? ` ${s.text}` : s.text;
      } else {
        line += `  ${s.text}`;
      }
      prevEndX = s.x + s.text.length * 4.2;
    }
    if (line.trim()) {
      lines.push(line.trim());
    }
  }
  return lines;
}

function extractTextFromPdfBuffer(buffer: Buffer): string {
  const latin = buffer.toString("latin1");
  const streams: string[] = [];
  const cmap = new Map<string, string>();

  // Pass 1: Decompress all streams & collect ToUnicode CMaps regardless of object order
  const streamRegex = /\bstream(?:\r\n|\n|\r)([\s\S]*?)(?:\r\n|\n|\r)?endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(latin)) !== null) {
    const headerStart = Math.max(0, match.index - 320);
    const dictSlice = latin.slice(headerStart, match.index);
    const decoded = decodePdfStreamBytes(match[1], dictSlice);
    if (!decoded) continue;

    parseToUnicodeCMap(decoded, cmap);
    if (
      decoded.includes("BT") &&
      (decoded.includes("Tj") || decoded.includes("TJ") || /'\s*$/m.test(decoded))
    ) {
      streams.push(decoded);
    }
  }

  // Pass 2: Extract positioned text spans across each content stream and reconstruct table rows
  const allLines: string[] = [];
  for (const content of streams) {
    const spans: PdfSpan[] = [];
    let curX = 0;
    let curY = 0;
    let lineStartX = 0;
    let leading = 14;

    const btRegex = /\bBT\b([\s\S]*?)\bET\b/g;
    let bt: RegExpExecArray | null;
    while ((bt = btRegex.exec(content)) !== null) {
      const block = bt[1];
      const tokenRegex =
        /([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+(Td|TD)\b|([+-]?\d+(?:\.\d+)?)\s+TL\b|\bT\*|[+-]?\d+(?:\.\d+)?\s+[+-]?\d+(?:\.\d+)?\s+[+-]?\d+(?:\.\d+)?\s+[+-]?\d+(?:\.\d+)?\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+Tm\b|\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(Tj|')|<([0-9A-Fa-f\s]+)>\s*Tj/g;

      let tok: RegExpExecArray | null;
      while ((tok = tokenRegex.exec(block)) !== null) {
        if (tok[3] === "Td" || tok[3] === "TD") {
          const dx = Number.parseFloat(tok[1] ?? "0");
          const dy = Number.parseFloat(tok[2] ?? "0");
          if (tok[3] === "TD") {
            leading = -dy || leading;
          }
          curX = lineStartX + dx;
          curY += dy;
          lineStartX = curX;
        } else if (tok[4] !== undefined) {
          leading = Number.parseFloat(tok[4]) || leading;
        } else if (tok[0] === "T*") {
          curY -= leading;
          curX = lineStartX;
        } else if (tok[5] !== undefined && tok[6] !== undefined) {
          curX = Number.parseFloat(tok[5] ?? "0");
          curY = Number.parseFloat(tok[6] ?? "0");
          lineStartX = curX;
        } else if (tok[7] !== undefined) {
          const inner = tok[7];
          const itemRegex =
            /\(((?:[^()\\]|\\.)*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g;
          let item: RegExpExecArray | null;
          let text = "";
          while ((item = itemRegex.exec(inner)) !== null) {
            if (item[1] !== undefined) {
              text += decodePdfLiteralString(item[1]);
            } else if (item[2] !== undefined) {
              text += decodePdfHexString(item[2], cmap);
            } else if (item[3] !== undefined) {
              const kern = Number.parseFloat(item[3]);
              if (kern <= -180 && !text.endsWith(" ")) {
                text += " ";
              }
            }
          }
          if (text) {
            spans.push({ x: curX, y: curY, text });
            curX += text.length * 4.2;
          }
        } else if (tok[8] !== undefined) {
          if (tok[9] === "'") {
            curY -= leading;
            curX = lineStartX;
          }
          const text = decodePdfLiteralString(tok[8]);
          if (text) {
            spans.push({ x: curX, y: curY, text });
            curX += text.length * 4.2;
          }
        } else if (tok[10] !== undefined) {
          const text = decodePdfHexString(tok[10], cmap);
          if (text) {
            spans.push({ x: curX, y: curY, text });
            curX += text.length * 4.2;
          }
        }
      }
    }

    allLines.push(...reconstructVisualRowsFromSpans(spans));
  }

  return allLines.join("\n");
}

export async function parseExamResultFileBuffer(params: {
  fileName: string;
  buffer: Buffer;
}): Promise<ExamResultParseOutput> {
  const ext = getFileExtension(params.fileName);

  if (ext === "csv") {
    return parseExamResultCsv(params.buffer.toString("utf8"));
  }

  if (ext === "txt") {
    return parseExamResultPlainText(params.buffer.toString("utf8"));
  }

  if (ext === "xlsx") {
    return parseXlsxExamResults(params.buffer);
  }

  if (ext === "docx") {
    return parseDocxExamResults(params.buffer);
  }

  if (ext === "pdf") {
    const extracted = extractTextFromPdfBuffer(params.buffer);
    if (extracted.trim().length < 15) {
      return {
        records: [],
        warnings: [
          "This PDF did not expose readable text streams (it may be scanned or use non-standard font encoding). You can paste text or add student result rows manually below, or upload Excel/CSV/Word.",
        ],
        detectedFormat: "none",
      };
    }
    return parseExamResultPlainText(extracted);
  }

  return {
    records: [],
    warnings: [`Unsupported exam result file extension: .${ext || "unknown"}.`],
    detectedFormat: "none",
  };
}
