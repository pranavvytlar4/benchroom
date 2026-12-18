import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  autoFillChecklistDocument,
  buildAutoFilledFilename,
  matchTemplateHeaderToField,
} from "@/lib/document-autofill";
import type { AutoFillChecklistRecord } from "@/lib/submission-roster";

const PPT_RECORDS: AutoFillChecklistRecord[] = [
  {
    sno: 1,
    name: "Meera Nair",
    rollNo: "25R21A6601",
    teamName: "Meera Nair (25R21A6601)",
    title: "Generative AI & Vision",
    submittedDate: "2026-12-10 09:30",
    githubUrl: "",
    websiteUrl: "",
    status: "Submitted",
    regulation: "R25",
    department: "CSM",
    batch: "2025 to 2029",
    year: "2 year",
    section: "CSM-A",
  },
  {
    sno: 2,
    name: "Arun Rao",
    rollNo: "25R21A6602",
    teamName: "Arun Rao (25R21A6602)",
    title: "Edge Inference",
    submittedDate: "2026-12-11 14:15",
    githubUrl: "",
    websiteUrl: "",
    status: "Submitted",
    regulation: "R25",
    department: "CSM",
    batch: "2025 to 2029",
    year: "2 year",
    section: "CSM-A",
  },
];

const PROJECT_RECORDS: AutoFillChecklistRecord[] = [
  {
    sno: 1,
    name: "Meera Nair",
    rollNo: "25R21A6601",
    teamName: "Meera Nair (25R21A6601), Zoya Khan (25R21A6605)",
    title: "Campus Navigator & Portal",
    submittedDate: "2026-12-12 10:00",
    githubUrl: "https://github.com/cmr/campus-nav",
    websiteUrl: "https://campus-nav.vercel.app",
    status: "Submitted",
    section: "CSM-A",
  },
  {
    sno: 2,
    name: "Arun Rao",
    rollNo: "25R21A6602",
    teamName: "Arun Rao (25R21A6602)",
    title: "Smart Compiler CLI",
    submittedDate: "2026-12-13 11:20",
    githubUrl: "https://github.com/cmr/smart-cli",
    websiteUrl: "",
    status: "Submitted",
    section: "CSM-A",
  },
];

function createTemplateDocxBuffer(documentXml: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file("word/document.xml", documentXml);
  return zip.generateAsync({ type: "uint8array" });
}

function createTemplateXlsxWithSharedStrings(
  headers: string[]
): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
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
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  );
  const siXml = headers.map((h) => `<si><t>${h}</t></si>`).join("");
  zip.file(
    "xl/sharedStrings.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${headers.length}" uniqueCount="${headers.length}">${siXml}</sst>`
  );
  const cellsXml = headers
    .map(
      (_h, idx) =>
        `<c r="${String.fromCharCode(65 + idx)}1" t="s"><v>${idx}</v></c>`
    )
    .join("");
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData><row r="1">${cellsXml}</row></sheetData>
</worksheet>`
  );
  return zip.generateAsync({ type: "uint8array" });
}

describe("document-autofill", () => {
  it("maps template headers cleanly with team prioritized before generic name", () => {
    expect(matchTemplateHeaderToField("Name of Team", "PROJECT")).toBe(
      "teamName"
    );
    expect(matchTemplateHeaderToField("Team Members", "PROJECT")).toBe(
      "teamName"
    );
    expect(matchTemplateHeaderToField("Name", "PPT")).toBe("name");
    expect(matchTemplateHeaderToField("Roll No.", "PPT")).toBe("rollNo");
    expect(matchTemplateHeaderToField("Date of Submitted", "PPT")).toBe(
      "submittedDate"
    );
    expect(matchTemplateHeaderToField("GitHub Link", "PROJECT")).toBe(
      "githubUrl"
    );
    expect(matchTemplateHeaderToField("Website Link", "PROJECT")).toBe(
      "websiteUrl"
    );
    expect(buildAutoFilledFilename("Empty Sheet.docx", "PPT")).toBe(
      "Empty-Sheet-filled.docx"
    );
  });

  it("fills a 0-byte empty .docx for PPT with Name, Roll No, Title, and Date of Submitted", async () => {
    const result = await autoFillChecklistDocument({
      fileBytes: new Uint8Array(0),
      fileName: "ppt-empty.docx",
      kind: "PPT",
      scopeHeading: "PPT Checklist — CSM-A",
      records: PPT_RECORDS,
    });

    expect(result.outputFileName).toBe("ppt-empty-filled.docx");
    expect(result.matchedTemplateHeaders).toBe(false);
    expect(result.filledRowCount).toBe(2);
    expect(result.columnHeaders).toEqual([
      "Name",
      "Roll No",
      "Title",
      "Date of Submitted",
    ]);

    const zip = await JSZip.loadAsync(result.bytes);
    const docXml = await zip.file("word/document.xml")!.async("string");
    expect(docXml).toContain("PPT Checklist — CSM-A");
    expect(docXml).toContain("Meera Nair");
    expect(docXml).toContain("25R21A6601");
    expect(docXml).toContain("Generative AI &amp; Vision");
    expect(docXml).toContain("2026-12-10 09:30");
  });

  it("fills an existing .docx table matching Project headers and removes blank placeholder rows", async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>CMR Technical Campus - CSM Department</w:t></w:r></w:p>
    <w:tbl>
      <w:tblPr><w:tblW w:w="9360" w:type="dxa"/></w:tblPr>
      <w:tr>
        <w:tc><w:tcPr><w:tcW w:w="900" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>S.No</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>Name of Team</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="2100" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>Title</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="1360" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>Date of Submitted</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="1300" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>GitHub Link</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="1300" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>Website Link</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr/>
  </w:body>
</w:document>`;

    const templateBytes = await createTemplateDocxBuffer(docXml);
    const result = await autoFillChecklistDocument({
      fileBytes: templateBytes,
      fileName: "Project Register.docx",
      kind: "PROJECT",
      records: PROJECT_RECORDS,
    });

    expect(result.matchedTemplateHeaders).toBe(true);
    expect(result.columnHeaders).toEqual([
      "S.No",
      "Name of Team",
      "Title",
      "Date of Submitted",
      "GitHub Link",
      "Website Link",
    ]);

    const outZip = await JSZip.loadAsync(result.bytes);
    const outDocXml = await outZip.file("word/document.xml")!.async("string");
    expect(outDocXml).toContain("CMR Technical Campus - CSM Department");
    expect(outDocXml).toContain("Meera Nair (25R21A6601), Zoya Khan (25R21A6605)");
    expect(outDocXml).toContain("Campus Navigator &amp; Portal");
    expect(outDocXml).toContain("https://github.com/cmr/campus-nav");
    expect(outDocXml).toContain("https://campus-nav.vercel.app");
    expect(outDocXml).toContain("https://github.com/cmr/smart-cli");

    // 1 header row + 2 data rows = 3 <w:tr> elements (blank placeholder removed)
    const trMatches = outDocXml.match(/<w:tr(?:\s|>)/g) ?? [];
    expect(trMatches).toHaveLength(3);
  });

  it("fills empty and sharedStrings-templated .xlsx workbooks", async () => {
    const blankProjectXlsx = await autoFillChecklistDocument({
      fileBytes: new Uint8Array(0),
      fileName: "blank-projects.xlsx",
      kind: "PROJECT",
      scopeHeading: "Projects — CSM-A",
      records: PROJECT_RECORDS,
    });
    expect(blankProjectXlsx.columnHeaders).toEqual([
      "Name of Team",
      "Title",
      "Date of Submitted",
      "GitHub Link",
      "Website Link",
    ]);
    const blankZip = await JSZip.loadAsync(blankProjectXlsx.bytes);
    const blankSheet = await blankZip
      .file("xl/worksheets/sheet1.xml")!
      .async("string");
    expect(blankSheet).toContain("Name of Team");
    expect(blankSheet).toContain("Campus Navigator &amp; Portal");
    expect(blankSheet).toContain("https://campus-nav.vercel.app");

    // Existing .xlsx whose header cells live in sharedStrings.xml
    const templateBytes = await createTemplateXlsxWithSharedStrings([
      "Roll No",
      "Student Name",
      "Title",
      "Date",
    ]);
    const filledTemplate = await autoFillChecklistDocument({
      fileBytes: templateBytes,
      fileName: "ppt-template.xlsx",
      kind: "PPT",
      records: PPT_RECORDS,
    });
    expect(filledTemplate.matchedTemplateHeaders).toBe(true);
    expect(filledTemplate.columnHeaders).toEqual([
      "Roll No",
      "Student Name",
      "Title",
      "Date",
    ]);
    const templateZip = await JSZip.loadAsync(filledTemplate.bytes);
    const templateSheet = await templateZip
      .file("xl/worksheets/sheet1.xml")!
      .async("string");
    // Column A row 2 is Roll No ("25R21A6601"), Column B row 2 is Student Name ("Meera Nair")
    expect(templateSheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">25R21A6601</t></is></c>');
    expect(templateSheet).toContain('<c r="B2" t="inlineStr"><is><t xml:space="preserve">Meera Nair</t></is></c>');
  });

  it("fills .csv, .md, and .txt files and rejects unsupported extensions", async () => {
    const emptyCsv = await autoFillChecklistDocument({
      fileBytes: new Uint8Array(0),
      fileName: "empty.csv",
      kind: "PPT",
      records: PPT_RECORDS,
    });
    const csvText = new TextDecoder().decode(emptyCsv.bytes);
    expect(csvText).toContain("Name,Roll No,Title,Date of Submitted");
    expect(csvText).toContain("Meera Nair,25R21A6601,Generative AI & Vision,2026-12-10 09:30");

    expect(matchTemplateHeaderToField("Regulation", "PPT")).toBe("regulation");
    expect(matchTemplateHeaderToField("Department", "PPT")).toBe("department");
    expect(matchTemplateHeaderToField("Batch", "PPT")).toBe("batch");
    expect(matchTemplateHeaderToField("Year", "PPT")).toBe("year");
    expect(matchTemplateHeaderToField("Section", "PPT")).toBe("section");

    const mdTemplate = `# Project Sheet\n\n| Name of Team | Title | Date of Submitted | GitHub Link | Website Link |\n| --- | --- | --- | --- | --- |\n| | | | | |\n`;
    const filledMd = await autoFillChecklistDocument({
      fileBytes: new TextEncoder().encode(mdTemplate),
      fileName: "checklist.md",
      kind: "PROJECT",
      records: PROJECT_RECORDS,
    });
    expect(filledMd.matchedTemplateHeaders).toBe(true);
    const mdText = new TextDecoder().decode(filledMd.bytes);
    expect(mdText).toContain("# Project Sheet");
    expect(mdText).toContain(
      "| Meera Nair (25R21A6601), Zoya Khan (25R21A6605) | Campus Navigator & Portal | 2026-12-12 10:00 | https://github.com/cmr/campus-nav | https://campus-nav.vercel.app |"
    );

    await expect(
      autoFillChecklistDocument({
        fileBytes: new Uint8Array(4),
        fileName: "unsupported.pdf",
        kind: "PPT",
        records: PPT_RECORDS,
      })
    ).rejects.toThrow("Unsupported file format");
  });
});
