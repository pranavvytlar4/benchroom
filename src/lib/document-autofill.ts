import JSZip from "jszip";
import {
  escapeCsvCell,
  type AutoFillChecklistRecord,
} from "@/lib/submission-roster";

export type AutoFillChecklistKind = "PPT" | "PROJECT";

export type AutoFillDocumentFormat = "docx" | "xlsx" | "csv" | "md" | "txt";

export type AutoFillFieldKey =
  | "sno"
  | "name"
  | "rollNo"
  | "teamName"
  | "title"
  | "submittedDate"
  | "githubUrl"
  | "websiteUrl"
  | "status"
  | "regulation"
  | "department"
  | "batch"
  | "year"
  | "section";

export interface AutoFillColumnSpec {
  key: AutoFillFieldKey | null;
  header: string;
}

export interface AutoFillDocumentParams {
  fileBytes: Uint8Array | ArrayBuffer;
  fileName: string;
  kind: AutoFillChecklistKind;
  scopeHeading?: string;
  records: ReadonlyArray<AutoFillChecklistRecord>;
}

export interface AutoFillDocumentResult {
  bytes: Uint8Array;
  outputFileName: string;
  mimeType: string;
  format: AutoFillDocumentFormat;
  filledRowCount: number;
  matchedTemplateHeaders: boolean;
  columnHeaders: string[];
}

export const DOCUMENT_AUTOFILL_ACCEPT = ".docx,.xlsx,.csv,.txt,.md";

export const MAX_DOCUMENT_AUTOFILL_BYTES = 15 * 1024 * 1024;

const PPT_DEFAULT_COLUMNS: ReadonlyArray<{
  key: AutoFillFieldKey;
  header: string;
}> = [
  { key: "name", header: "Name" },
  { key: "rollNo", header: "Roll No" },
  { key: "title", header: "Title" },
  { key: "submittedDate", header: "Date of Submitted" },
];

const PROJECT_DEFAULT_COLUMNS: ReadonlyArray<{
  key: AutoFillFieldKey;
  header: string;
}> = [
  { key: "teamName", header: "Name of Team" },
  { key: "title", header: "Title" },
  { key: "submittedDate", header: "Date of Submitted" },
  { key: "githubUrl", header: "GitHub Link" },
  { key: "websiteUrl", header: "Website Link" },
];

export function getDefaultAutoFillColumns(
  kind: AutoFillChecklistKind
): AutoFillColumnSpec[] {
  const source =
    kind === "PPT" ? PPT_DEFAULT_COLUMNS : PROJECT_DEFAULT_COLUMNS;
  return source.map((col) => ({ ...col }));
}

export function getAutoFillFieldValue(
  record: AutoFillChecklistRecord,
  key: AutoFillFieldKey | null
): string {
  if (!key) return "";
  switch (key) {
    case "sno":
      return String(record.sno);
    case "name":
      return record.name;
    case "rollNo":
      return record.rollNo;
    case "teamName":
      return record.teamName;
    case "title":
      return record.title;
    case "submittedDate":
      return record.submittedDate;
    case "githubUrl":
      return record.githubUrl;
    case "websiteUrl":
      return record.websiteUrl;
    case "status":
      return record.status;
    case "regulation":
      return record.regulation ?? "";
    case "department":
      return record.department ?? "";
    case "batch":
      return record.batch ?? "";
    case "year":
      return record.year ?? "";
    case "section":
      return record.section;
  }
}

function normalizeHeaderToken(headerText: string): string {
  return headerText
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchTemplateHeaderToField(
  headerText: string,
  kind: AutoFillChecklistKind
): AutoFillFieldKey | null {
  const normalized = normalizeHeaderToken(headerText);
  if (!normalized) return null;

  if (
    normalized === "#" ||
    normalized === "no" ||
    normalized === "s no" ||
    normalized === "sno" ||
    normalized === "sl no" ||
    normalized === "slno" ||
    normalized === "sr no" ||
    normalized === "srno" ||
    normalized.includes("serial")
  ) {
    return "sno";
  }

  // Match team / members BEFORE generic "name" so "Name of Team" maps to teamName.
  if (
    normalized.includes("team") ||
    normalized.includes("member") ||
    normalized.includes("group") ||
    normalized.includes("participant")
  ) {
    return "teamName";
  }

  if (
    normalized.includes("roll") ||
    normalized.includes("ht no") ||
    normalized.includes("htno") ||
    normalized.includes("hall ticket") ||
    normalized.includes("hallticket") ||
    normalized.includes("usn") ||
    normalized.includes("reg no") ||
    normalized.includes("registration") ||
    normalized === "id" ||
    normalized === "student id"
  ) {
    return "rollNo";
  }

  if (
    normalized.includes("github") ||
    normalized.includes("git hub") ||
    normalized.includes("repo") ||
    normalized.includes("source code") ||
    normalized === "git" ||
    normalized === "git link"
  ) {
    return "githubUrl";
  }

  if (
    normalized.includes("website") ||
    normalized.includes("web site") ||
    normalized.includes("web link") ||
    normalized.includes("live link") ||
    normalized.includes("live url") ||
    normalized.includes("hosted") ||
    normalized.includes("deploy") ||
    normalized.includes("demo") ||
    normalized === "url" ||
    normalized === "site link" ||
    normalized === "app link"
  ) {
    return "websiteUrl";
  }

  if (
    normalized.includes("date") ||
    normalized.includes("submitted on") ||
    normalized.includes("submission on") ||
    normalized.includes("uploaded") ||
    normalized.includes("timestamp") ||
    normalized.includes("time")
  ) {
    return "submittedDate";
  }

  if (
    normalized.includes("title") ||
    normalized.includes("topic") ||
    normalized === "ppt" ||
    normalized === "presentation" ||
    normalized === "project" ||
    normalized === "project name" ||
    normalized === "ppt name"
  ) {
    return "title";
  }

  if (normalized.includes("regulation") || normalized === "reg") {
    return "regulation";
  }

  if (
    normalized.includes("department") ||
    normalized === "dept" ||
    normalized === "branch"
  ) {
    return "department";
  }

  if (normalized.includes("batch")) {
    return "batch";
  }

  if (normalized.includes("year") || normalized === "yr") {
    return "year";
  }

  if (normalized.includes("section") || normalized === "sec") {
    return "section";
  }

  if (normalized.includes("status") || normalized.includes("state")) {
    return "status";
  }

  if (normalized.includes("name")) {
    return kind === "PROJECT" ? "teamName" : "name";
  }

  return null;
}

export function detectDocumentFormat(fileName: string): AutoFillDocumentFormat {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".xlsx")) return "xlsx";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "md";
  if (lower.endsWith(".txt")) return "txt";

  throw new Error(
    "Unsupported file format. Please upload a .docx, .xlsx, .csv, .txt, or .md document."
  );
}

export function buildAutoFilledFilename(
  originalFileName: string,
  kind: AutoFillChecklistKind,
  extension?: string
): string {
  const trimmed = originalFileName.trim() || `${kind.toLowerCase()}-checklist.docx`;
  const lastDot = trimmed.lastIndexOf(".");
  const rawBase = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const rawExt = lastDot > 0 ? trimmed.slice(lastDot + 1).toLowerCase() : "";
  const finalExt = (extension || rawExt || "docx").replace(/^\./, "");

  const cleanBase =
    rawBase
      .replace(/\s+/g, "-")
      .replace(/[^a-zA-Z0-9._-]+/g, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || `${kind.toLowerCase()}-checklist`;

  if (cleanBase.toLowerCase().endsWith("-filled")) {
    return `${cleanBase}.${finalExt}`;
  }
  return `${cleanBase}-filled.${finalExt}`;
}

export function triggerBinaryDownload(
  filename: string,
  bytes: Uint8Array,
  mimeType: string
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function stripInvalidXmlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd)
    ) {
      out += input[i];
    }
  }
  return out;
}

function escapeXml(input: string): string {
  return stripInvalidXmlChars(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function resolveColumnsFromHeaders(
  rawHeaders: ReadonlyArray<string>,
  kind: AutoFillChecklistKind
): { matched: boolean; columns: AutoFillColumnSpec[] } {
  const mapped: AutoFillColumnSpec[] = rawHeaders.map((raw) => ({
    header: raw.trim(),
    key: matchTemplateHeaderToField(raw, kind),
  }));

  const matchCount = mapped.filter((col) => col.key !== null).length;
  const nonEmptyCount = mapped.filter((col) => col.header.length > 0).length;

  const isMatch =
    matchCount >= 2 || (matchCount >= 1 && nonEmptyCount <= 2);

  if (!isMatch) {
    return {
      matched: false,
      columns: getDefaultAutoFillColumns(kind),
    };
  }

  return {
    matched: true,
    columns: mapped.map((col, idx) => ({
      key: col.key,
      header: col.header || `Column ${idx + 1}`,
    })),
  };
}

// ---------------------------------------------------------------------------
// DOCX Generation / Auto-Fill
// ---------------------------------------------------------------------------

function extractParagraphsTextFromDocxFragment(xml: string): string {
  const paragraphs = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p\s*\/>/g);
  if (!paragraphs || paragraphs.length === 0) {
    return extractWordTextNodes(xml);
  }
  return paragraphs
    .map((p) => extractWordTextNodes(p))
    .filter((line) => line.length > 0)
    .join(" ");
}

function extractWordTextNodes(xml: string): string {
  const matches = xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g);
  let combined = "";
  for (const match of matches) {
    combined += decodeXmlEntities(match[1] ?? "");
  }
  return combined.replace(/\s+/g, " ").trim();
}

function extractCellsFromWordRow(rowXml: string): string[] {
  const cells = rowXml.match(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g) ?? [];
  return cells.map((cell) => extractParagraphsTextFromDocxFragment(cell));
}

function computeDocxColumnWidths(
  columns: ReadonlyArray<AutoFillColumnSpec>,
  kind: AutoFillChecklistKind
): number[] {
  const totalWidth = 9360; // 6.5 inches in twips (letter portrait with 1" margins)
  if (columns.length === 0) return [totalWidth];

  const weightByKey: Record<AutoFillFieldKey, number> = {
    sno: 6,
    name: 22,
    rollNo: 15,
    teamName: 24,
    title: kind === "PPT" ? 39 : 24,
    submittedDate: 18,
    githubUrl: 17,
    websiteUrl: 17,
    status: 12,
    regulation: 10,
    department: 12,
    batch: 14,
    year: 10,
    section: 12,
  };

  const weights = columns.map((col) =>
    col.key ? weightByKey[col.key] ?? 16 : 16
  );
  const weightSum = weights.reduce((sum, w) => sum + w, 0) || 1;
  const widths = weights.map((w) =>
    Math.max(600, Math.round((w / weightSum) * totalWidth))
  );
  const currentSum = widths.reduce((sum, w) => sum + w, 0);
  widths[widths.length - 1] += totalWidth - currentSum;
  return widths;
}

function buildDocxParagraphXml(params: {
  text: string;
  bold?: boolean;
  fontSizeHalfPoints?: number;
  colorHex?: string;
  spaceAfter?: number;
}): string {
  const size = params.fontSizeHalfPoints ?? 20;
  const rPrParts = [
    params.bold ? "<w:b/>" : "",
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`,
    params.colorHex ? `<w:color w:val="${params.colorHex}"/>` : "",
  ]
    .filter(Boolean)
    .join("");
  const pPr = `<w:pPr><w:spacing w:before="40" w:after="${params.spaceAfter ?? 40}"/></w:pPr>`;
  return `<w:p>${pPr}<w:r><w:rPr>${rPrParts}</w:rPr><w:t xml:space="preserve">${escapeXml(params.text)}</w:t></w:r></w:p>`;
}

function buildDocxTableCellXml(params: {
  text: string;
  widthDxa: number;
  isHeader?: boolean;
  colorHex?: string;
  fillHex?: string;
  fontSizeHalfPoints?: number;
  tcBordersXml?: string;
}): string {
  const shadingXml = params.fillHex
    ? `<w:shd w:val="clear" w:color="auto" w:fill="${params.fillHex}"/>`
    : "";
  const bordersXml = params.tcBordersXml ?? "";
  const tcPr = `<w:tcPr><w:tcW w:w="${params.widthDxa}" w:type="dxa"/>${bordersXml}${shadingXml}<w:vAlign w:val="center"/></w:tcPr>`;
  const p = buildDocxParagraphXml({
    text: params.text,
    bold: params.isHeader,
    fontSizeHalfPoints: params.fontSizeHalfPoints ?? (params.isHeader ? 20 : 18),
    colorHex: params.colorHex ?? (params.isHeader ? "FFFFFF" : "1E293B"),
    spaceAfter: 20,
  });
  return `<w:tc>${tcPr}${p}</w:tc>`;
}

function buildDocxDataRowXml(params: {
  values: ReadonlyArray<string>;
  widths: ReadonlyArray<number>;
  striped: boolean;
  isHeader?: boolean;
  tcBordersXml?: string;
}): string {
  const trPr = params.isHeader ? "<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>" : "<w:trPr><w:cantSplit/></w:trPr>";
  const cellsXml = params.values
    .map((val, idx) =>
      buildDocxTableCellXml({
        text: val,
        widthDxa: params.widths[idx] ?? 1800,
        isHeader: params.isHeader,
        fillHex: params.isHeader ? "1E293B" : params.striped ? "F8FAFC" : undefined,
        tcBordersXml: params.tcBordersXml,
      })
    )
    .join("");
  return `<w:tr>${trPr}${cellsXml}</w:tr>`;
}

function buildFullDocxTableXml(params: {
  columns: ReadonlyArray<AutoFillColumnSpec>;
  records: ReadonlyArray<AutoFillChecklistRecord>;
  kind: AutoFillChecklistKind;
}): string {
  const widths = computeDocxColumnWidths(params.columns, params.kind);
  const tblPr = [
    "<w:tblPr>",
    '<w:tblW w:w="9360" w:type="dxa"/>',
    "<w:tblBorders>",
    '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>',
    '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>',
    "</w:tblBorders>",
    '<w:tblCellMar><w:top w:w="90" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar>',
    '<w:tblLayout w:type="fixed"/>',
    "</w:tblPr>",
  ].join("");

  const tblGrid = `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;

  const headerRow = buildDocxDataRowXml({
    values: params.columns.map((c) => c.header),
    widths,
    striped: false,
    isHeader: true,
  });

  const dataRows = params.records
    .map((record, index) =>
      buildDocxDataRowXml({
        values: params.columns.map((c) => getAutoFillFieldValue(record, c.key)),
        widths,
        striped: index % 2 === 1,
      })
    )
    .join("");

  return `<w:tbl>${tblPr}${tblGrid}${headerRow}${dataRows}</w:tbl>`;
}

function createEmptyDocxPackage(): JSZip {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );
  zip.file(
    "word/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>
        <w:sz w:val="20"/>
        <w:szCs w:val="20"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1080" w:right="1440" w:bottom="1080" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`
  );
  return zip;
}

function findMatchingTagRanges(
  xml: string,
  tagName: string
): Array<{ start: number; end: number; xml: string }> {
  const results: Array<{ start: number; end: number; xml: string }> = [];
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let cursor = 0;

  while (cursor < xml.length) {
    const start = xml.indexOf(openToken, cursor);
    if (start === -1) break;
    const afterName = xml[start + openToken.length];
    if (
      afterName !== ">" &&
      afterName !== " " &&
      afterName !== "\t" &&
      afterName !== "\r" &&
      afterName !== "\n" &&
      afterName !== "/"
    ) {
      cursor = start + openToken.length;
      continue;
    }

    let depth = 1;
    let searchPos = start + openToken.length;
    while (depth > 0 && searchPos < xml.length) {
      const nextOpen = xml.indexOf(openToken, searchPos);
      const nextClose = xml.indexOf(closeToken, searchPos);
      if (nextClose === -1) break;

      if (nextOpen !== -1 && nextOpen < nextClose) {
        const ch = xml[nextOpen + openToken.length];
        if (
          ch === ">" ||
          ch === " " ||
          ch === "\t" ||
          ch === "\r" ||
          ch === "\n"
        ) {
          depth += 1;
        }
        searchPos = nextOpen + openToken.length;
      } else {
        depth -= 1;
        searchPos = nextClose + closeToken.length;
      }
    }

    if (depth === 0) {
      results.push({
        start,
        end: searchPos,
        xml: xml.slice(start, searchPos),
      });
      cursor = searchPos;
    } else {
      break;
    }
  }

  return results;
}

function buildRowsForExistingDocxTable(params: {
  tableXml: string;
  headerRowIndex: number;
  rows: ReadonlyArray<{ start: number; end: number; xml: string }>;
  columns: ReadonlyArray<AutoFillColumnSpec>;
  records: ReadonlyArray<AutoFillChecklistRecord>;
  kind: AutoFillChecklistKind;
}): string {
  const headerRow = params.rows[params.headerRowIndex];
  if (!headerRow) {
    return buildFullDocxTableXml({
      columns: params.columns,
      records: params.records,
      kind: params.kind,
    });
  }

  // Extract cell widths from existing header cells or gridCol if available
  const widthMatches = Array.from(
    headerRow.xml.matchAll(/<w:tcW\s+[^>]*w:w="(\d+)"/g)
  );
  const fallbackWidths = computeDocxColumnWidths(params.columns, params.kind);
  const widths = params.columns.map((_, idx) => {
    const parsed = Number.parseInt(widthMatches[idx]?.[1] ?? "", 10);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : fallbackWidths[idx] ?? 1800;
  });

  const sampleBorderMatch = params.tableXml.match(
    /<w:tcBorders>[\s\S]*?<\/w:tcBorders>/
  );
  const tcBordersXml =
    sampleBorderMatch?.[0] ??
    '<w:tcBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tcBorders>';

  const newRowsXml = params.records
    .map((record, index) =>
      buildDocxDataRowXml({
        values: params.columns.map((c) => getAutoFillFieldValue(record, c.key)),
        widths,
        striped: index % 2 === 1,
        tcBordersXml,
      })
    )
    .join("");

  // Keep everything in the table up through the end of the matched header row,
  // preserving existing table properties, grid, and header formatting.
  // Keep any non-empty rows after headerRowIndex? Usually templates have blank placeholder rows after header;
  // strip empty placeholder rows and keep </w:tbl> at the end.
  const prefixThroughHeader = params.tableXml.slice(0, headerRow.end);
  const trailingRows = params.rows.slice(params.headerRowIndex + 1);
  const nonEmptyTrailing = trailingRows
    .filter((row) =>
      extractCellsFromWordRow(row.xml).some((cell) => cell.trim().length > 0)
    )
    .map((row) => row.xml)
    .join("");

  const closingTblIdx = params.tableXml.lastIndexOf("</w:tbl>");
  if (closingTblIdx === -1) {
    return `${prefixThroughHeader}${nonEmptyTrailing}${newRowsXml}</w:tbl>`;
  }

  return `${prefixThroughHeader}${nonEmptyTrailing}${newRowsXml}</w:tbl>`;
}

async function autoFillDocx(params: {
  bytes: Uint8Array;
  kind: AutoFillChecklistKind;
  scopeHeading?: string;
  records: ReadonlyArray<AutoFillChecklistRecord>;
}): Promise<{
  bytes: Uint8Array;
  matchedTemplateHeaders: boolean;
  columnHeaders: string[];
}> {
  const zip =
    params.bytes.byteLength === 0
      ? createEmptyDocxPackage()
      : await JSZip.loadAsync(params.bytes);

  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error(
      "Invalid Word document (.docx): missing word/document.xml."
    );
  }

  let docXml = await docFile.async("string");
  const tables = findMatchingTagRanges(docXml, "w:tbl");

  let matchedTemplateHeaders = false;
  let columnHeaders = getDefaultAutoFillColumns(params.kind).map(
    (c) => c.header
  );

  // Try matching an existing table with recognized checklist headers first
  let updatedExistingTable = false;
  for (const table of tables) {
    const rows = findMatchingTagRanges(table.xml, "w:tr");
    for (let rIdx = 0; rIdx < Math.min(rows.length, 4); rIdx += 1) {
      const cells = extractCellsFromWordRow(rows[rIdx].xml);
      const resolved = resolveColumnsFromHeaders(cells, params.kind);
      if (resolved.matched) {
        const replacedTableXml = buildRowsForExistingDocxTable({
          tableXml: table.xml,
          headerRowIndex: rIdx,
          rows,
          columns: resolved.columns,
          records: params.records,
          kind: params.kind,
        });
        docXml =
          docXml.slice(0, table.start) +
          replacedTableXml +
          docXml.slice(table.end);
        matchedTemplateHeaders = true;
        columnHeaders = resolved.columns.map((c) => c.header);
        updatedExistingTable = true;
        break;
      }
    }
    if (updatedExistingTable) break;
  }

  // If the doc has an existing completely blank table (no recognized headers & no text inside), replace it
  if (!updatedExistingTable && tables.length > 0) {
    const firstTable = tables[0];
    const tableText = extractWordTextNodes(firstTable.xml);
    if (tableText.length === 0) {
      const cols = getDefaultAutoFillColumns(params.kind);
      const fullTable = buildFullDocxTableXml({
        columns: cols,
        records: params.records,
        kind: params.kind,
      });
      docXml =
        docXml.slice(0, firstTable.start) +
        fullTable +
        docXml.slice(firstTable.end);
      columnHeaders = cols.map((c) => c.header);
      updatedExistingTable = true;
    }
  }

  // Otherwise append a clean formatted table before <w:sectPr or </w:body>
  if (!updatedExistingTable) {
    const cols = getDefaultAutoFillColumns(params.kind);
    columnHeaders = cols.map((c) => c.header);

    const bodyStartMatch = docXml.match(/<w:body(?:\s[^>]*)?>/);
    const bodyEndIdx = docXml.lastIndexOf("</w:body>");
    if (!bodyStartMatch || bodyEndIdx === -1) {
      throw new Error(
        "Invalid Word document (.docx): missing <w:body> element."
      );
    }

    const bodyInnerStart =
      (bodyStartMatch.index ?? 0) + bodyStartMatch[0].length;
    const bodyInnerXml = docXml.slice(bodyInnerStart, bodyEndIdx);
    const existingBodyText = extractWordTextNodes(bodyInnerXml);

    const headingParagraph =
      existingBodyText.length === 0 && params.scopeHeading
        ? buildDocxParagraphXml({
            text: params.scopeHeading,
            bold: true,
            fontSizeHalfPoints: 26,
            colorHex: "0F172A",
            spaceAfter: 120,
          })
        : "";

    const fullTableXml = buildFullDocxTableXml({
      columns: cols,
      records: params.records,
      kind: params.kind,
    });
    const trailingSpacer = buildDocxParagraphXml({
      text: "",
      fontSizeHalfPoints: 20,
      spaceAfter: 40,
    });

    const sectPrIdx = bodyInnerXml.lastIndexOf("<w:sectPr");
    const insertPos =
      sectPrIdx !== -1 ? bodyInnerStart + sectPrIdx : bodyEndIdx;

    docXml =
      docXml.slice(0, insertPos) +
      headingParagraph +
      fullTableXml +
      trailingSpacer +
      docXml.slice(insertPos);
  }

  zip.file("word/document.xml", docXml);
  const outBytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
  });

  return {
    bytes: outBytes,
    matchedTemplateHeaders,
    columnHeaders,
  };
}

// ---------------------------------------------------------------------------
// XLSX Generation / Auto-Fill
// ---------------------------------------------------------------------------

function columnIndexToLetters(colIndex: number): string {
  let num = colIndex + 1;
  let letters = "";
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

function cellRefToColumnIndex(cellRef: string): number {
  const match = cellRef.match(/^([A-Za-z]+)/);
  if (!match) return 0;
  const letters = match[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseSharedStringsXml(xml: string): string[] {
  const strings: string[] = [];
  const siMatches = xml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g);
  for (const siMatch of siMatches) {
    const inner = siMatch[1] ?? "";
    const tMatches = inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g);
    let text = "";
    for (const tMatch of tMatches) {
      text += decodeXmlEntities(tMatch[1] ?? "");
    }
    strings.push(text);
  }
  return strings;
}

function extractXmlAttribute(attrs: string, name: string): string | null {
  const regex = new RegExp(`\\b${name}="([^"]*)"`);
  const match = attrs.match(regex);
  return match ? match[1] : null;
}

function parseWorksheetRows(
  sheetXml: string,
  sharedStrings: ReadonlyArray<string>
): Array<{
  rowNumber: number;
  start: number;
  end: number;
  xml: string;
  cells: Array<{ colIndex: number; value: string }>;
}> {
  const rows: Array<{
    rowNumber: number;
    start: number;
    end: number;
    xml: string;
    cells: Array<{ colIndex: number; value: string }>;
  }> = [];

  const rowMatches = sheetXml.matchAll(
    /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g
  );

  for (const match of rowMatches) {
    const full = match[0];
    const attrs = match[1] ?? match[3] ?? "";
    const inner = match[2] ?? "";
    const start = match.index ?? 0;
    const end = start + full.length;
    const rAttr = extractXmlAttribute(attrs, "r");
    const rowNumber =
      rAttr && Number.isFinite(Number.parseInt(rAttr, 10))
        ? Number.parseInt(rAttr, 10)
        : rows.length + 1;

    const cells: Array<{ colIndex: number; value: string }> = [];
    const cellMatches = inner.matchAll(
      /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g
    );
    let fallbackCol = 0;

    for (const cMatch of cellMatches) {
      const cAttrs = cMatch[1] ?? cMatch[3] ?? "";
      const cInner = cMatch[2] ?? "";
      const refAttr = extractXmlAttribute(cAttrs, "r");
      const colIndex = refAttr ? cellRefToColumnIndex(refAttr) : fallbackCol;
      fallbackCol = colIndex + 1;

      const typeAttr = extractXmlAttribute(cAttrs, "t") ?? "";
      let value = "";
      if (typeAttr === "s") {
        const vMatch = cInner.match(/<v>(\d+)<\/v>/);
        const ssIdx = vMatch ? Number.parseInt(vMatch[1], 10) : -1;
        value = sharedStrings[ssIdx] ?? "";
      } else if (typeAttr === "inlineStr") {
        const tMatches = cInner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g);
        for (const tm of tMatches) {
          value += decodeXmlEntities(tm[1] ?? "");
        }
      } else {
        const vMatch = cInner.match(/<v>([\s\S]*?)<\/v>/);
        value = vMatch ? decodeXmlEntities(vMatch[1] ?? "") : "";
      }

      cells.push({ colIndex, value: value.trim() });
    }

    rows.push({ rowNumber, start, end, xml: full, cells });
  }

  return rows;
}

function buildXlsxInlineRowXml(params: {
  rowNumber: number;
  cells: ReadonlyArray<{ colIndex: number; value: string }>;
  styleIndex?: number;
}): string {
  const sAttr =
    params.styleIndex !== undefined ? ` s="${params.styleIndex}"` : "";
  const cellsXml = params.cells
    .map((cell) => {
      const ref = `${columnIndexToLetters(cell.colIndex)}${params.rowNumber}`;
      return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.value)}</t></is></c>`;
    })
    .join("");
  return `<row r="${params.rowNumber}">${cellsXml}</row>`;
}

function createEmptyXlsxPackage(): JSZip {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Checklist" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData/>
</worksheet>`
  );
  return zip;
}

async function resolveFirstWorksheetPath(zip: JSZip): Promise<string> {
  if (zip.file("xl/worksheets/sheet1.xml")) {
    return "xl/worksheets/sheet1.xml";
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort();
  if (sheetFiles.length > 0) {
    return sheetFiles[0];
  }

  throw new Error(
    "Invalid Excel workbook (.xlsx): no worksheet XML found."
  );
}

async function autoFillXlsx(params: {
  bytes: Uint8Array;
  kind: AutoFillChecklistKind;
  scopeHeading?: string;
  records: ReadonlyArray<AutoFillChecklistRecord>;
}): Promise<{
  bytes: Uint8Array;
  matchedTemplateHeaders: boolean;
  columnHeaders: string[];
}> {
  const isNewEmptyWorkbook = params.bytes.byteLength === 0;
  const zip = isNewEmptyWorkbook
    ? createEmptyXlsxPackage()
    : await JSZip.loadAsync(params.bytes);

  const sheetPath = await resolveFirstWorksheetPath(zip);
  const sheetFile = zip.file(sheetPath);
  if (!sheetFile) {
    throw new Error("Invalid Excel workbook (.xlsx): missing worksheet XML.");
  }

  let sheetXml = await sheetFile.async("string");
  const sharedStringsFile = zip.file("xl/sharedStrings.xml");
  const sharedStrings = sharedStringsFile
    ? parseSharedStringsXml(await sharedStringsFile.async("string"))
    : [];

  const sheetDataMatch = sheetXml.match(
    /<sheetData(?:\s[^>]*)?>([\s\S]*?)<\/sheetData>|<sheetData\s*\/>/
  );
  if (!sheetDataMatch || sheetDataMatch.index === undefined) {
    throw new Error(
      "Invalid Excel workbook (.xlsx): missing <sheetData> element."
    );
  }

  const parsedRows = parseWorksheetRows(sheetDataMatch[0], sharedStrings);

  let matchedTemplateHeaders = false;
  let matchedRowIndex = -1;
  let resolvedColsByColIndex: Array<{ colIndex: number; spec: AutoFillColumnSpec }> =
    [];

  for (let i = 0; i < Math.min(parsedRows.length, 10); i += 1) {
    const row = parsedRows[i];
    if (row.cells.length === 0) continue;
    const maxCol = Math.max(...row.cells.map((c) => c.colIndex));
    const denseHeaders = Array.from({ length: maxCol + 1 }, (_, colIdx) => {
      return row.cells.find((c) => c.colIndex === colIdx)?.value ?? "";
    });
    const resolved = resolveColumnsFromHeaders(denseHeaders, params.kind);
    if (resolved.matched) {
      matchedTemplateHeaders = true;
      matchedRowIndex = i;
      resolvedColsByColIndex = resolved.columns.map((spec, colIdx) => ({
        colIndex: colIdx,
        spec,
      }));
      break;
    }
  }

  let newSheetDataInner = "";
  let columnHeaders: string[] = [];
  let maxRowUsed = 1;
  let maxColUsed = 0;

  if (matchedTemplateHeaders && matchedRowIndex !== -1) {
    const headerRow = parsedRows[matchedRowIndex];
    const preservedPrefixRows = parsedRows
      .slice(0, matchedRowIndex + 1)
      .map((r) => r.xml)
      .join("");
    const nonEmptyTrailingRows = parsedRows
      .slice(matchedRowIndex + 1)
      .filter((r) => r.cells.some((c) => c.value.length > 0))
      .map((r) => r.xml)
      .join("");

    let nextRowNum =
      Math.max(
        headerRow.rowNumber,
        ...parsedRows
          .slice(matchedRowIndex + 1)
          .filter((r) => r.cells.some((c) => c.value.length > 0))
          .map((r) => r.rowNumber)
      ) + 1;

    const appendedRows = params.records
      .map((record) => {
        const rowXml = buildXlsxInlineRowXml({
          rowNumber: nextRowNum,
          cells: resolvedColsByColIndex.map(({ colIndex, spec }) => ({
            colIndex,
            value: getAutoFillFieldValue(record, spec.key),
          })),
        });
        nextRowNum += 1;
        return rowXml;
      })
      .join("");

    newSheetDataInner = `${preservedPrefixRows}${nonEmptyTrailingRows}${appendedRows}`;
    columnHeaders = resolvedColsByColIndex.map((c) => c.spec.header);
    maxRowUsed = Math.max(headerRow.rowNumber, nextRowNum - 1);
    maxColUsed = Math.max(0, resolvedColsByColIndex.length - 1);
  } else {
    const cols = getDefaultAutoFillColumns(params.kind);
    columnHeaders = cols.map((c) => c.header);

    const nonEmptyExistingRows = parsedRows.filter((r) =>
      r.cells.some((c) => c.value.length > 0)
    );
    const preservedRows = nonEmptyExistingRows.map((r) => r.xml).join("");
    let nextRowNum =
      nonEmptyExistingRows.length > 0
        ? Math.max(...nonEmptyExistingRows.map((r) => r.rowNumber)) + 2
        : 1;

    const titleRow =
      nonEmptyExistingRows.length === 0 && params.scopeHeading
        ? buildXlsxInlineRowXml({
            rowNumber: nextRowNum++,
            cells: [{ colIndex: 0, value: params.scopeHeading }],
          })
        : "";

    const headerRow = buildXlsxInlineRowXml({
      rowNumber: nextRowNum++,
      styleIndex: isNewEmptyWorkbook ? 1 : undefined,
      cells: cols.map((spec, colIndex) => ({
        colIndex,
        value: spec.header,
      })),
    });

    const dataRows = params.records
      .map((record) =>
        buildXlsxInlineRowXml({
          rowNumber: nextRowNum++,
          cells: cols.map((spec, colIndex) => ({
            colIndex,
            value: getAutoFillFieldValue(record, spec.key),
          })),
        })
      )
      .join("");

    newSheetDataInner = `${preservedRows}${titleRow}${headerRow}${dataRows}`;
    maxRowUsed = Math.max(1, nextRowNum - 1);
    maxColUsed = Math.max(0, cols.length - 1);
  }

  const sheetDataStart = sheetDataMatch.index;
  const sheetDataEnd = sheetDataStart + sheetDataMatch[0].length;
  sheetXml =
    sheetXml.slice(0, sheetDataStart) +
    `<sheetData>${newSheetDataInner}</sheetData>` +
    sheetXml.slice(sheetDataEnd);

  const dimensionRef = `A1:${columnIndexToLetters(maxColUsed)}${maxRowUsed}`;
  if (/<dimension\s+ref="[^"]*"\s*\/>/.test(sheetXml)) {
    sheetXml = sheetXml.replace(
      /<dimension\s+ref="[^"]*"\s*\/>/,
      `<dimension ref="${dimensionRef}"/>`
    );
  }

  zip.file(sheetPath, sheetXml);
  const outBytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
  });

  return {
    bytes: outBytes,
    matchedTemplateHeaders,
    columnHeaders,
  };
}

// ---------------------------------------------------------------------------
// CSV / Markdown / Text Auto-Fill
// ---------------------------------------------------------------------------

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") {
        i += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function autoFillCsv(params: {
  bytes: Uint8Array;
  kind: AutoFillChecklistKind;
  records: ReadonlyArray<AutoFillChecklistRecord>;
}): {
  bytes: Uint8Array;
  matchedTemplateHeaders: boolean;
  columnHeaders: string[];
} {
  const rawText = new TextDecoder("utf-8").decode(params.bytes).trim();
  const existingRows = rawText.length > 0 ? parseCsvRows(rawText) : [];

  let matchedTemplateHeaders = false;
  let matchedRowIdx = -1;
  let columns = getDefaultAutoFillColumns(params.kind);

  for (let i = 0; i < Math.min(existingRows.length, 5); i += 1) {
    const candidate = existingRows[i];
    if (candidate.every((cell) => cell.trim().length === 0)) continue;
    const resolved = resolveColumnsFromHeaders(candidate, params.kind);
    if (resolved.matched) {
      matchedTemplateHeaders = true;
      matchedRowIdx = i;
      columns = resolved.columns;
      break;
    }
  }

  const lines: string[] = [];

  if (matchedTemplateHeaders && matchedRowIdx !== -1) {
    for (let i = 0; i <= matchedRowIdx; i += 1) {
      lines.push(existingRows[i].map((c) => escapeCsvCell(c)).join(","));
    }
    for (let i = matchedRowIdx + 1; i < existingRows.length; i += 1) {
      if (existingRows[i].some((c) => c.trim().length > 0)) {
        lines.push(existingRows[i].map((c) => escapeCsvCell(c)).join(","));
      }
    }
  } else {
    for (const row of existingRows) {
      if (row.some((c) => c.trim().length > 0)) {
        lines.push(row.map((c) => escapeCsvCell(c)).join(","));
      }
    }
    lines.push(columns.map((c) => escapeCsvCell(c.header)).join(","));
  }

  for (const record of params.records) {
    lines.push(
      columns
        .map((c) => escapeCsvCell(getAutoFillFieldValue(record, c.key)))
        .join(",")
    );
  }

  const csvOutput = `\uFEFF${lines.join("\n")}\n`;
  return {
    bytes: new TextEncoder().encode(csvOutput),
    matchedTemplateHeaders,
    columnHeaders: columns.map((c) => c.header),
  };
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function splitMarkdownPipeRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((part) => part.trim());
}

function isMarkdownSeparatorLine(line: string): boolean {
  const cells = splitMarkdownPipeRow(line);
  return (
    cells.length > 0 &&
    cells.every((c) => /^:?-{3,}:?$/.test(c.trim()))
  );
}

function autoFillMarkdownOrText(params: {
  bytes: Uint8Array;
  format: "md" | "txt";
  kind: AutoFillChecklistKind;
  scopeHeading?: string;
  records: ReadonlyArray<AutoFillChecklistRecord>;
}): {
  bytes: Uint8Array;
  matchedTemplateHeaders: boolean;
  columnHeaders: string[];
} {
  const existingText = new TextDecoder("utf-8")
    .decode(params.bytes)
    .replace(/\r\n/g, "\n");
  const lines = existingText.split("\n");

  let matchedTemplateHeaders = false;
  let columns = getDefaultAutoFillColumns(params.kind);

  if (params.format === "md") {
    let pipeHeaderIdx = -1;
    let separatorIdx = -1;

    for (let i = 0; i < lines.length - 1; i += 1) {
      if (lines[i].includes("|") && isMarkdownSeparatorLine(lines[i + 1])) {
        const headers = splitMarkdownPipeRow(lines[i]);
        const resolved = resolveColumnsFromHeaders(headers, params.kind);
        if (resolved.matched) {
          matchedTemplateHeaders = true;
          columns = resolved.columns;
          pipeHeaderIdx = i;
          separatorIdx = i + 1;
          break;
        }
      }
    }

    if (matchedTemplateHeaders && pipeHeaderIdx !== -1 && separatorIdx !== -1) {
      const before = lines.slice(0, separatorIdx + 1);
      const dataLines = params.records.map(
        (record) =>
          `| ${columns
            .map((c) => escapeMarkdownCell(getAutoFillFieldValue(record, c.key)))
            .join(" | ")} |`
      );
      const remaining = lines
        .slice(separatorIdx + 1)
        .filter((line) => {
          if (!line.includes("|")) return line.trim().length > 0;
          return splitMarkdownPipeRow(line).some((cell) => cell.length > 0);
        });
      const out = [...before, ...dataLines, ...remaining].join("\n").trimEnd() + "\n";
      return {
        bytes: new TextEncoder().encode(out),
        matchedTemplateHeaders: true,
        columnHeaders: columns.map((c) => c.header),
      };
    }

    const prefix = existingText.trim();
    const parts: string[] = [];
    if (prefix.length > 0) {
      parts.push(prefix, "");
    } else if (params.scopeHeading) {
      parts.push(`# ${params.scopeHeading}`, "");
    }

    parts.push(`| ${columns.map((c) => escapeMarkdownCell(c.header)).join(" | ")} |`);
    parts.push(`| ${columns.map(() => "---").join(" | ")} |`);
    for (const record of params.records) {
      parts.push(
        `| ${columns
          .map((c) => escapeMarkdownCell(getAutoFillFieldValue(record, c.key)))
          .join(" | ")} |`
      );
    }

    return {
      bytes: new TextEncoder().encode(`${parts.join("\n")}\n`),
      matchedTemplateHeaders: false,
      columnHeaders: columns.map((c) => c.header),
    };
  }

  // Plain text (.txt): check first few non-empty lines for delimited headers (tab or pipe)
  for (let i = 0; i < Math.min(lines.length, 6); i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const delimiter = line.includes("\t")
      ? "\t"
      : line.includes("|")
        ? "|"
        : null;
    if (!delimiter) continue;

    const rawCells =
      delimiter === "|"
        ? splitMarkdownPipeRow(line)
        : line.split("\t").map((c) => c.trim());
    const resolved = resolveColumnsFromHeaders(rawCells, params.kind);
    if (resolved.matched) {
      matchedTemplateHeaders = true;
      columns = resolved.columns;
      const before = lines.slice(0, i + 1);
      const sep = delimiter === "\t" ? "\t" : " | ";
      const dataLines = params.records.map((record) =>
        columns
          .map((c) => getAutoFillFieldValue(record, c.key))
          .join(sep)
      );
      const out = [...before, ...dataLines].join("\n").trimEnd() + "\n";
      return {
        bytes: new TextEncoder().encode(out),
        matchedTemplateHeaders: true,
        columnHeaders: columns.map((c) => c.header),
      };
    }
  }

  const prefix = existingText.trim();
  const outLines: string[] = [];
  if (prefix.length > 0) {
    outLines.push(prefix, "");
  } else if (params.scopeHeading) {
    outLines.push(params.scopeHeading, "=".repeat(params.scopeHeading.length), "");
  }
  outLines.push(columns.map((c) => c.header).join("\t"));
  for (const record of params.records) {
    outLines.push(
      columns.map((c) => getAutoFillFieldValue(record, c.key)).join("\t")
    );
  }

  return {
    bytes: new TextEncoder().encode(`${outLines.join("\n")}\n`),
    matchedTemplateHeaders: false,
    columnHeaders: columns.map((c) => c.header),
  };
}

// ---------------------------------------------------------------------------
// Main Entrypoint
// ---------------------------------------------------------------------------

export async function autoFillChecklistDocument(
  params: AutoFillDocumentParams
): Promise<AutoFillDocumentResult> {
  const bytes =
    params.fileBytes instanceof Uint8Array
      ? params.fileBytes
      : new Uint8Array(params.fileBytes);

  if (bytes.byteLength > MAX_DOCUMENT_AUTOFILL_BYTES) {
    throw new Error(
      "Document is larger than 15 MB. Please upload a smaller template document."
    );
  }

  const format = detectDocumentFormat(params.fileName);
  const outputFileName = buildAutoFilledFilename(
    params.fileName,
    params.kind,
    format
  );

  if (format === "docx") {
    const result = await autoFillDocx({
      bytes,
      kind: params.kind,
      scopeHeading: params.scopeHeading,
      records: params.records,
    });
    return {
      ...result,
      outputFileName,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      format,
      filledRowCount: params.records.length,
    };
  }

  if (format === "xlsx") {
    const result = await autoFillXlsx({
      bytes,
      kind: params.kind,
      scopeHeading: params.scopeHeading,
      records: params.records,
    });
    return {
      ...result,
      outputFileName,
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      format,
      filledRowCount: params.records.length,
    };
  }

  if (format === "csv") {
    const result = autoFillCsv({
      bytes,
      kind: params.kind,
      records: params.records,
    });
    return {
      ...result,
      outputFileName,
      mimeType: "text/csv;charset=utf-8",
      format,
      filledRowCount: params.records.length,
    };
  }

  const result = autoFillMarkdownOrText({
    bytes,
    format,
    kind: params.kind,
    scopeHeading: params.scopeHeading,
    records: params.records,
  });

  return {
    ...result,
    outputFileName,
    mimeType:
      format === "md"
        ? "text/markdown;charset=utf-8"
        : "text/plain;charset=utf-8",
    format,
    filledRowCount: params.records.length,
  };
}
