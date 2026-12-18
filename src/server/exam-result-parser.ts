import zlib from "node:zlib";
import JSZip from "jszip";
import { getDocumentProxy } from "unpdf";
import {
  looksLikeRollNumber,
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

type PdfMatrix = [number, number, number, number, number, number];

type PdfSpan = {
  x: number;
  y: number;
  text: string;
  fontSize: number;
  rotated: boolean;
};

function multiplyPdfMatrices(m1: PdfMatrix, m2: PdfMatrix): PdfMatrix {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

function applyPdfMatrix(m: PdfMatrix, x: number, y: number): { x: number; y: number } {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

function estimatePdfSpanWidth(text: string, fontSize: number): number {
  let width = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === " ") width += fontSize * 0.28;
    else if ("1iIlj.,!|/:;'-".includes(ch)) width += fontSize * 0.36;
    else if ("MWmw@#%&".includes(ch)) width += fontSize * 0.78;
    else if (/[A-Z0-9]/.test(ch)) width += fontSize * 0.58;
    else width += fontSize * 0.5;
  }
  return width;
}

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

function reconstructVisualRowsFromSpans(rawSpans: PdfSpan[]): string[] {
  if (rawSpans.length === 0) return [];

  // Collapse vertical/rotated column header spans (90deg rotated text in college mark sheets)
  const horizontalSpans: PdfSpan[] = [];
  const rotatedSpans = rawSpans.filter((s) => s.rotated);
  for (const s of rawSpans) {
    if (!s.rotated) horizontalSpans.push(s);
  }

  if (rotatedSpans.length > 0) {
    const xCols: { x: number; parts: PdfSpan[] }[] = [];
    for (const s of rotatedSpans) {
      const clean = s.text.replace(/\s+/g, " ").trim();
      if (!clean) continue;
      let bucket = xCols.find((c) => Math.abs(c.x - s.x) <= 6);
      if (!bucket) {
        bucket = { x: s.x, parts: [] };
        xCols.push(bucket);
      }
      bucket.parts.push({ ...s, text: clean });
    }
    const headerY =
      xCols.reduce(
        (maxY, col) =>
          Math.max(maxY, ...col.parts.map((p) => p.y)),
        -Infinity
      ) + 1;
    for (const col of xCols) {
      col.parts.sort((a, b) => a.y - b.y);
      const joined = col.parts.map((p) => p.text).join(" ").trim();
      if (joined) {
        horizontalSpans.push({
          x: col.x,
          y: Number.isFinite(headerY) ? headerY : col.parts[0].y,
          text: joined,
          fontSize: col.parts[0].fontSize,
          rotated: false,
        });
      }
    }
  }

  // Bucket spans into visual horizontal rows using proportional vertical tolerance
  const buckets: { y: number; spans: PdfSpan[] }[] = [];
  for (const span of horizontalSpans) {
    const clean = span.text.replace(/[\r\n\t\x00]+/g, "  ").trim();
    if (!clean) continue;

    const tol = Math.max(2.8, Math.min(5.5, span.fontSize * 0.42));
    let matchBucket = buckets.find((b) => Math.abs(b.y - span.y) <= tol);
    if (!matchBucket) {
      matchBucket = { y: span.y, spans: [] };
      buckets.push(matchBucket);
    }
    matchBucket.spans.push({ ...span, text: clean });
  }

  // Top-to-bottom in standard PDF coordinates means descending Y
  buckets.sort((a, b) => b.y - a.y);

  const lines: string[] = [];
  for (const bucket of buckets) {
    bucket.spans.sort((a, b) => a.x - b.x);
    let line = "";
    let prevEndX: number | null = null;
    for (const s of bucket.spans) {
      const fs = Math.max(6, Math.min(18, s.fontSize || 10));
      if (!line) {
        line = s.text;
      } else if (prevEndX !== null) {
        const gap = s.x - prevEndX;
        if (gap >= Math.max(6, fs * 0.72)) {
          line += `  ${s.text}`;
        } else if (gap >= Math.max(1.8, fs * 0.2)) {
          line += ` ${s.text}`;
        } else {
          line += s.text;
        }
      } else {
        line += `  ${s.text}`;
      }
      prevEndX = s.x + estimatePdfSpanWidth(s.text, fs);
    }
    if (line.trim()) {
      lines.push(line.trim());
    }
  }
  return lines;
}

function buildFontResourcesFromPdf(
  latin: string,
  objectCmaps: Map<number, Map<string, string>>,
  globalCmap: Map<string, string>
): Map<string, Map<string, string>> {
  const fontAliasToCmap = new Map<string, Map<string, string>>();
  const fontObjToToUnicode = new Map<number, number>();

  // Match PDF font dictionary objects referencing /ToUnicode <num> 0 R
  const objRegex = /(\d+)\s+0\s+obj\b([\s\S]*?)\bendobj\b/g;
  let objMatch: RegExpExecArray | null;
  while ((objMatch = objRegex.exec(latin)) !== null) {
    const objId = Number.parseInt(objMatch[1], 10);
    const body = objMatch[2];
    const toUniMatch = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(body);
    if (toUniMatch) {
      fontObjToToUnicode.set(objId, Number.parseInt(toUniMatch[1], 10));
    }
  }

  // Match resource /Font << /F1 12 0 R /F2 15 0 R >> declarations
  const fontDictRegex = /\/Font\s*<<([\s\S]*?)>>/g;
  let dictMatch: RegExpExecArray | null;
  while ((dictMatch = fontDictRegex.exec(latin)) !== null) {
    const aliasRegex = /\/([A-Za-z0-9._+-]+)\s+(\d+)\s+0\s+R/g;
    let aliasMatch: RegExpExecArray | null;
    while ((aliasMatch = aliasRegex.exec(dictMatch[1])) !== null) {
      const alias = aliasMatch[1];
      const fontObjId = Number.parseInt(aliasMatch[2], 10);
      const toUniObjId = fontObjToToUnicode.get(fontObjId);
      const resolvedCmap = toUniObjId ? objectCmaps.get(toUniObjId) : undefined;
      if (resolvedCmap && !fontAliasToCmap.has(alias)) {
        fontAliasToCmap.set(alias, resolvedCmap);
      }
    }
  }

  if (fontAliasToCmap.size === 0 && globalCmap.size > 0) {
    fontAliasToCmap.set("__DEFAULT__", globalCmap);
  }
  return fontAliasToCmap;
}

function extractTextFromPdfBuffer(buffer: Buffer): string {
  const latin = buffer.toString("latin1");
  const streams: string[] = [];
  const globalCmap = new Map<string, string>();
  const objectCmaps = new Map<number, Map<string, string>>();

  // Pass 1: Decompress all streams (associated with enclosing obj number when present)
  const streamRegex = /\bstream(?:\r\n|\n|\r)([\s\S]*?)(?:\r\n|\n|\r)?endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(latin)) !== null) {
    const headerStart = Math.max(0, match.index - 420);
    const dictSlice = latin.slice(headerStart, match.index);
    const decoded = decodePdfStreamBytes(match[1], dictSlice);
    if (!decoded) continue;

    if (decoded.includes("beginbfchar") || decoded.includes("beginbfrange")) {
      parseToUnicodeCMap(decoded, globalCmap);
      const objHeaderMatches = Array.from(
        dictSlice.matchAll(/(\d+)\s+0\s+obj\b/g)
      );
      const lastObjMatch = objHeaderMatches[objHeaderMatches.length - 1];
      if (lastObjMatch) {
        const objNum = Number.parseInt(lastObjMatch[1], 10);
        const objMap = new Map<string, string>();
        parseToUnicodeCMap(decoded, objMap);
        objectCmaps.set(objNum, objMap);
      }
    }

    if (
      decoded.includes("BT") &&
      (decoded.includes("Tj") || decoded.includes("TJ") || /'\s*$/m.test(decoded))
    ) {
      streams.push(decoded);
    }
  }

  const fontAliasCmaps = buildFontResourcesFromPdf(latin, objectCmaps, globalCmap);

  // Pass 2: Extract positioned text spans with CTM, font size, per-font CMap, & rotation support
  const allLines: string[] = [];
  for (const content of streams) {
    const spans: PdfSpan[] = [];
    const ctmStack: PdfMatrix[] = [[1, 0, 0, 1, 0, 0]];
    const currentCtm = () => ctmStack[ctmStack.length - 1];

    let activeFontAlias = "";
    let activeFontSize = 10;
    let activeCmap = globalCmap;
    let tm: PdfMatrix = [1, 0, 0, 1, 0, 0];
    let tlm: PdfMatrix = [1, 0, 0, 1, 0, 0];
    let leading = 14;
    let inTextObject = false;

    const tokenRegex =
      /\b(q|Q|BT|ET|T\*)\b|([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+(cm|Tm)\b|\/([A-Za-z0-9._+-]+)\s+([+-]?\d+(?:\.\d+)?)\s+Tf\b|([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+(Td|TD)\b|([+-]?\d+(?:\.\d+)?)\s+TL\b|\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(Tj|')|<([0-9A-Fa-f\s]+)>\s*Tj/g;

    let tok: RegExpExecArray | null;
    while ((tok = tokenRegex.exec(content)) !== null) {
      const kw = tok[1];
      if (kw === "q") {
        ctmStack.push([...currentCtm()] as PdfMatrix);
        continue;
      }
      if (kw === "Q") {
        if (ctmStack.length > 1) ctmStack.pop();
        continue;
      }
      if (kw === "BT") {
        inTextObject = true;
        tm = [1, 0, 0, 1, 0, 0];
        tlm = [1, 0, 0, 1, 0, 0];
        continue;
      }
      if (kw === "ET") {
        inTextObject = false;
        continue;
      }
      if (kw === "T*") {
        tlm = [tlm[0], tlm[1], tlm[2], tlm[3], tlm[4], tlm[5] - leading];
        tm = [...tlm] as PdfMatrix;
        continue;
      }

      if (tok[8] === "cm") {
        const nextMat: PdfMatrix = [
          Number.parseFloat(tok[2]),
          Number.parseFloat(tok[3]),
          Number.parseFloat(tok[4]),
          Number.parseFloat(tok[5]),
          Number.parseFloat(tok[6]),
          Number.parseFloat(tok[7]),
        ];
        ctmStack[ctmStack.length - 1] = multiplyPdfMatrices(nextMat, currentCtm());
        continue;
      }

      if (tok[8] === "Tm") {
        tm = [
          Number.parseFloat(tok[2]),
          Number.parseFloat(tok[3]),
          Number.parseFloat(tok[4]),
          Number.parseFloat(tok[5]),
          Number.parseFloat(tok[6]),
          Number.parseFloat(tok[7]),
        ];
        tlm = [...tm] as PdfMatrix;
        continue;
      }

      if (tok[9] !== undefined && tok[10] !== undefined) {
        activeFontAlias = tok[9];
        const parsedFs = Number.parseFloat(tok[10]);
        if (Number.isFinite(parsedFs) && parsedFs > 0) {
          activeFontSize = parsedFs;
        }
        activeCmap = fontAliasCmaps.get(activeFontAlias) ?? globalCmap;
        continue;
      }

      if (!inTextObject) {
        continue;
      }

      if (tok[13] === "Td" || tok[13] === "TD") {
        const dx = Number.parseFloat(tok[11] ?? "0");
        const dy = Number.parseFloat(tok[12] ?? "0");
        if (tok[13] === "TD") {
          leading = -dy || leading;
        }
        tlm = [
          tlm[0],
          tlm[1],
          tlm[2],
          tlm[3],
          tlm[0] * dx + tlm[2] * dy + tlm[4],
          tlm[1] * dx + tlm[3] * dy + tlm[5],
        ];
        tm = [...tlm] as PdfMatrix;
        continue;
      }

      if (tok[14] !== undefined) {
        leading = Number.parseFloat(tok[14]) || leading;
        continue;
      }

      let renderedText = "";
      if (tok[15] !== undefined) {
        const inner = tok[15];
        const itemRegex =
          /\(((?:[^()\\]|\\.)*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g;
        let item: RegExpExecArray | null;
        while ((item = itemRegex.exec(inner)) !== null) {
          if (item[1] !== undefined) {
            renderedText += decodePdfLiteralString(item[1]);
          } else if (item[2] !== undefined) {
            renderedText += decodePdfHexString(item[2], activeCmap);
          } else if (item[3] !== undefined) {
            const kern = Number.parseFloat(item[3]);
            // Only insert spaces on wide kerning gaps (>= 0.34em) to keep digits/codes unsplit
            if (kern <= -340 && renderedText && !renderedText.endsWith(" ")) {
              renderedText += " ";
            }
          }
        }
      } else if (tok[16] !== undefined) {
        if (tok[17] === "'") {
          tlm = [tlm[0], tlm[1], tlm[2], tlm[3], tlm[4], tlm[5] - leading];
          tm = [...tlm] as PdfMatrix;
        }
        renderedText = decodePdfLiteralString(tok[16]);
      } else if (tok[18] !== undefined) {
        renderedText = decodePdfHexString(tok[18], activeCmap);
      }

      if (renderedText) {
        const ctm = currentCtm();
        const combined = multiplyPdfMatrices(tm, ctm);
        const pos = applyPdfMatrix(ctm, tm[4], tm[5]);
        const scaleX = Math.hypot(combined[0], combined[1]) || 1;
        const scaleY = Math.hypot(combined[2], combined[3]) || 1;
        const effectiveSize = Math.max(
          5,
          Math.min(24, activeFontSize * Math.min(scaleX, scaleY))
        );
        const isRotated =
          Math.abs(combined[1]) > Math.abs(combined[0]) * 1.2 ||
          Math.abs(combined[2]) > Math.abs(combined[3]) * 1.2;
        const normalizedY = ctm[3] < 0 ? -pos.y : pos.y;

        spans.push({
          x: pos.x,
          y: normalizedY,
          text: renderedText,
          fontSize: effectiveSize,
          rotated: isRotated,
        });

        const advance = estimatePdfSpanWidth(renderedText, activeFontSize);
        tm = [
          tm[0],
          tm[1],
          tm[2],
          tm[3],
          tm[4] + advance * tm[0],
          tm[5] + advance * tm[1],
        ];
      }
    }

    allLines.push(...reconstructVisualRowsFromSpans(spans));
  }

  return allLines.join("\n");
}

type PdfPageTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  dir: string;
  hasEOL: boolean;
  rotated90: boolean;
  rotatedDir: number;
};

type CellFragment = {
  x: number;
  endX: number;
  text: string;
};

function mergePageItemsIntoRowsAndMatrix(pageItems: PdfPageTextItem[]): {
  lines: string[];
  matrix: string[][];
} {
  const horizontal: PdfPageTextItem[] = [];
  const vertical: PdfPageTextItem[] = [];

  for (const item of pageItems) {
    if (!item.str || !item.str.replace(/\u0000/g, "").trim()) {
      continue;
    }
    if (item.dir === "ttb" || item.rotated90) {
      vertical.push(item);
    } else {
      horizontal.push(item);
    }
  }

  // Determine the Y coordinate of the horizontal header row (or first student row)
  // so 90-degree rotated column headers snap cleanly into the same table header row.
  let highestDataY: number | null = null;
  for (const item of horizontal) {
    if (looksLikeRollNumber(item.str)) {
      if (highestDataY === null || item.y > highestDataY) {
        highestDataY = item.y;
      }
    }
  }

  // Reassemble 90deg vertical / rotated headers grouped along X coordinate
  if (vertical.length > 0) {
    const colClusters: { x: number; parts: PdfPageTextItem[] }[] = [];
    for (const item of vertical) {
      let cluster = colClusters.find((c) => Math.abs(c.x - item.x) <= 8);
      if (!cluster) {
        cluster = { x: item.x, parts: [] };
        colClusters.push(cluster);
      }
      cluster.parts.push(item);
    }

    const assembledClusters = colClusters
      .map((cluster) => {
        const cwScore = cluster.parts.reduce(
          (sum, p) => sum + p.rotatedDir,
          0
        );
        cluster.parts.sort((a, b) =>
          cwScore < 0 ? b.y - a.y : a.y - b.y
        );
        const joined = cluster.parts
          .map((p) => p.str.trim())
          .filter(Boolean)
          .join(" ")
          .trim();
        const minY = Math.min(...cluster.parts.map((p) => p.y));
        const maxY = Math.max(...cluster.parts.map((p) => p.y));
        const fs = cluster.parts[0]?.fontSize || 9;
        return {
          cluster,
          joined,
          minY,
          maxY,
          fs,
        };
      })
      .filter((c) => c.joined.length > 0);

    // Find a horizontal header row above first data row to snap rotated column headers onto
    let snappedHeaderY: number | null = null;
    if (assembledClusters.length > 0) {
      const bandMinY = Math.min(...assembledClusters.map((c) => c.minY));
      const bandMaxY = Math.max(...assembledClusters.map((c) => c.maxY));
      const headerRowCandidates = horizontal.filter(
        (h) =>
          (highestDataY === null || h.y > highestDataY + 4) &&
          h.y >= bandMinY - 16 &&
          h.y <= bandMaxY + 45
      );
      if (headerRowCandidates.length > 0) {
        const yGroups: { y: number; count: number; hasKeyLabel: boolean }[] = [];
        for (const cand of headerRowCandidates) {
          let g = yGroups.find((item) => Math.abs(item.y - cand.y) <= 6);
          if (!g) {
            g = { y: cand.y, count: 0, hasKeyLabel: false };
            yGroups.push(g);
          }
          g.count += 1;
          if (/^(?:s\.?\s*no|sl\.?\s*no|htno|roll|reg|name)/i.test(cand.str.trim())) {
            g.hasKeyLabel = true;
          }
        }
        yGroups.sort((a, b) => {
          if (a.hasKeyLabel !== b.hasKeyLabel) return a.hasKeyLabel ? -1 : 1;
          if (a.count !== b.count) return b.count - a.count;
          return a.y - b.y;
        });
        snappedHeaderY = yGroups[0]?.y ?? null;
      }
      if (snappedHeaderY === null) {
        snappedHeaderY = bandMinY;
      }
    }

    for (const { cluster, joined, minY, fs } of assembledClusters) {
      const targetY =
        snappedHeaderY !== null && Math.abs(minY - snappedHeaderY) <= 120
          ? snappedHeaderY
          : minY;
      const colWidth = Math.max(8, fs);
      horizontal.push({
        ...cluster.parts[0],
        str: joined,
        x: cluster.x - colWidth / 2,
        y: targetY,
        width: colWidth,
        dir: "ltr",
        rotated90: false,
      });
    }
  }

  // Group horizontal items into visual Y-rows (descending Y = top to bottom)
  const rowBuckets: { y: number; items: PdfPageTextItem[] }[] = [];
  for (const item of horizontal) {
    const fs = Math.max(6, Math.min(24, item.fontSize || 10));
    const tol = Math.max(2.6, Math.min(6, fs * 0.42));
    let bucket = rowBuckets.find((b) => Math.abs(b.y - item.y) <= tol);
    if (!bucket) {
      bucket = { y: item.y, items: [] };
      rowBuckets.push(bucket);
    }
    bucket.items.push(item);
  }
  rowBuckets.sort((a, b) => b.y - a.y);

  // Merge glyphs within the same row into distinct X-cell fragments
  const rowFragments: CellFragment[][] = [];
  const rawBucketItemsByRow: PdfPageTextItem[][] = [];
  for (const bucket of rowBuckets) {
    bucket.items.sort((a, b) => a.x - b.x);
    const cells: CellFragment[] = [];
    for (const item of bucket.items) {
      const text = item.str.replace(/[\r\n\t\u0000]+/g, " ").trim();
      if (!text) continue;
      const fs = Math.max(6, Math.min(24, item.fontSize || 10));
      const itemWidth =
        item.width > 0 ? item.width : estimatePdfSpanWidth(text, fs);
      const itemEndX = item.x + itemWidth;

      const prev = cells[cells.length - 1];
      if (!prev) {
        cells.push({ x: item.x, endX: itemEndX, text });
        continue;
      }

      const gap = item.x - prev.endX;
      if (gap < Math.max(1.2, fs * 0.16)) {
        prev.text += text;
        prev.endX = Math.max(prev.endX, itemEndX);
      } else if (gap < Math.max(5.8, fs * 0.72)) {
        prev.text += ` ${text}`;
        prev.endX = Math.max(prev.endX, itemEndX);
      } else {
        cells.push({ x: item.x, endX: itemEndX, text });
      }
    }
    if (cells.length > 0) {
      rowFragments.push(cells);
      rawBucketItemsByRow.push(bucket.items);
    }
  }

  const lines = rowFragments.map((row) => row.map((c) => c.text).join("  "));

  // Build X-anchor columns from table data rows on this page for blank-cell & multi-row alignment
  const dataRowFragments = rowFragments.filter(
    (cells) =>
      cells.length >= 3 &&
      cells.some((c) => looksLikeRollNumber(c.text))
  );

  if (dataRowFragments.length === 0) {
    return {
      lines,
      matrix: rowFragments.map((row) => row.map((c) => c.text)),
    };
  }

  // Collect modal column intervals (tight <= 8pt clustering so adjacent mark columns never merge)
  const anchors: { center: number; count: number }[] = [];
  const sampleGridRows = dataRowFragments.slice(0, 25);
  for (const row of sampleGridRows) {
    for (const cell of row) {
      const center = (cell.x + cell.endX) / 2;
      let match = anchors.find((a) => Math.abs(a.center - center) <= 8);
      if (!match) {
        match = { center, count: 0 };
        anchors.push(match);
      }
      match.center = (match.center * match.count + center) / (match.count + 1);
      match.count += 1;
    }
  }

  // Keep consistent column anchors or fallback cleanly
  const minCount = Math.max(1, Math.floor(sampleGridRows.length * 0.35));
  const columnCenters = anchors
    .filter((a) => a.count >= minCount)
    .map((a) => a.center)
    .sort((a, b) => a - b);

  if (columnCenters.length < 3) {
    return {
      lines,
      matrix: rowFragments.map((row) => row.map((c) => c.text)),
    };
  }

  const findNearestCol = (centerX: number) => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < columnCenters.length; i += 1) {
      const dist = Math.abs(columnCenters[i] - centerX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const matrix: string[][] = [];
  for (let rowIndex = 0; rowIndex < rowFragments.length; rowIndex += 1) {
    const row = rowFragments[rowIndex];
    const isDataRow = row.some((c) => looksLikeRollNumber(c.text));

    // Banner/title rows spanning widely above table keep as single-cell preamble row
    if (
      !isDataRow &&
      row.length === 1 &&
      row[0].endX - row[0].x > 160 &&
      rawBucketItemsByRow[rowIndex].length <= 3
    ) {
      matrix.push([row[0].text]);
      continue;
    }

    const alignedRow = Array<string>(columnCenters.length).fill("");
    if (isDataRow) {
      for (const cell of row) {
        const idx = findNearestCol((cell.x + cell.endX) / 2);
        alignedRow[idx] = alignedRow[idx]
          ? `${alignedRow[idx]} ${cell.text}`
          : cell.text;
      }
    } else {
      // On header/non-data rows, route each raw PDF text item independently by X
      // so wide adjacent header labels (e.g. Sub1 & Sub2 separated by 4pt) never merge.
      const items = rawBucketItemsByRow[rowIndex];
      const slotItems: PdfPageTextItem[][] = Array.from(
        { length: columnCenters.length },
        () => []
      );
      for (const item of items) {
        const cleanStr = item.str.replace(/[\r\n\t\u0000]+/g, " ").trim();
        if (!cleanStr) continue;
        const fs = Math.max(6, Math.min(24, item.fontSize || 10));
        const w = item.width > 0 ? item.width : estimatePdfSpanWidth(cleanStr, fs);
        const idx = findNearestCol(item.x + w / 2);
        slotItems[idx].push(item);
      }
      for (let colIdx = 0; colIdx < columnCenters.length; colIdx += 1) {
        const itemsInCol = slotItems[colIdx];
        if (itemsInCol.length === 0) continue;
        let built = "";
        let prevEnd: number | null = null;
        let prevY: number | null = null;
        for (const it of itemsInCol) {
          const cleanStr = it.str.replace(/[\r\n\t\u0000]+/g, " ").trim();
          if (!cleanStr) continue;
          const fs = Math.max(6, Math.min(24, it.fontSize || 10));
          const w = it.width > 0 ? it.width : estimatePdfSpanWidth(cleanStr, fs);
          const lineChanged =
            prevY !== null && Math.abs(it.y - prevY) > Math.max(2, fs * 0.35);
          if (!built) {
            built = cleanStr;
          } else if (
            lineChanged ||
            (prevEnd !== null && it.x - prevEnd >= Math.max(1.2, fs * 0.16))
          ) {
            built += ` ${cleanStr}`;
          } else {
            built += cleanStr;
          }
          prevEnd = Math.max(prevEnd ?? 0, it.x + w);
          prevY = it.y;
        }
        alignedRow[colIdx] = built.trim();
      }
    }
    matrix.push(alignedRow);
  }

  return { lines, matrix };
}

function scoreParsedOutputQuality(output: ExamResultParseOutput): number {
  if (output.records.length === 0) return 0;
  let namedSubjectCount = 0;
  let totalSubjectCount = 0;
  let codeCount = 0;

  for (const rec of output.records.slice(0, 20)) {
    for (const sub of rec.subjects) {
      totalSubjectCount += 1;
      if (sub.subjectCode) codeCount += 1;
      if (sub.subjectName && !/^Column \d+$/i.test(sub.subjectName)) {
        namedSubjectCount += 1;
      }
    }
  }

  return (
    output.records.length * 10 +
    namedSubjectCount * 25 +
    codeCount * 20 +
    totalSubjectCount * 5
  );
}

async function parsePdfWithUnpdf(
  buffer: Buffer
): Promise<ExamResultParseOutput | null> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
    if (!pdf || pdf.numPages === 0) {
      return null;
    }

    const allLines: string[] = [];
    const allMatrixRows: string[][] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      try {
        const textContent = await page.getTextContent();
        const pageItems: PdfPageTextItem[] = [];
        for (const rawItem of textContent.items) {
          if (!("str" in rawItem) || rawItem.str == null) continue;
          const [a, b, c, d, tx, ty] = rawItem.transform as [
            number,
            number,
            number,
            number,
            number,
            number,
          ];
          const rotated90 =
            Math.abs(b) > Math.abs(a) * 1.2 && Math.abs(c) > Math.abs(d) * 1.2;
          const fontSize = Math.max(
            5,
            Math.min(24, Math.hypot(c, d) || Math.hypot(a, b) || 10)
          );
          pageItems.push({
            str: rawItem.str,
            x: tx,
            y: ty,
            width: typeof rawItem.width === "number" ? rawItem.width : 0,
            height: typeof rawItem.height === "number" ? rawItem.height : fontSize,
            fontSize,
            dir: rotated90 ? "ttb" : rawItem.dir || "ltr",
            hasEOL: Boolean(rawItem.hasEOL),
            rotated90,
            rotatedDir: rotated90 ? (b >= 0 ? 1 : -1) : 0,
          });
        }
        if (pageItems.length === 0) continue;
        const { lines, matrix } = mergePageItemsIntoRowsAndMatrix(pageItems);
        allLines.push(...lines);
        allMatrixRows.push(...matrix);
      } finally {
        page.cleanup?.();
      }
    }

    if (allLines.length === 0 && allMatrixRows.length === 0) {
      return null;
    }

    const candidates: ExamResultParseOutput[] = [];
    if (allMatrixRows.length > 0) {
      candidates.push(parseExamResultMatrix(allMatrixRows));
    }
    if (allLines.length > 0) {
      candidates.push(parseExamResultPlainText(allLines.join("\n")));
    }

    let best: ExamResultParseOutput | null = null;
    let bestScore = -1;
    for (const candidate of candidates) {
      const score = scoreParsedOutputQuality(candidate);
      if (candidate.records.length > 0 && score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
  } catch {
    return null;
  } finally {
    await pdf?.loadingTask?.destroy?.();
  }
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
    const unpdfResult = await parsePdfWithUnpdf(params.buffer);
    if (unpdfResult && unpdfResult.records.length > 0) {
      return unpdfResult;
    }

    const extracted = extractTextFromPdfBuffer(params.buffer);
    if (extracted.trim().length < 15) {
      return {
        records: [],
        warnings: [
          "This PDF did not expose readable text streams (it may be scanned or use non-standard font encoding). Upload an Excel (.xlsx), CSV (.csv), Word (.docx), or text-based PDF file.",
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
