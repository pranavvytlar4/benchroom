import zlib from "node:zlib";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  applySubjectMappingsToRecords,
  canUploadExamResultDocuments,
  canViewUploadedExamResultDocuments,
  dedupeParsedExamResultRows,
  enrichExamResultSubjectsWithCatalog,
  extractSubjectCodeAndName,
  looksLikeRollNumber,
  parseExamResultCsv,
  parseExamResultMatrix,
  parseExamResultPlainText,
} from "@/lib/exam-results";
import { isValidOrgStorageUrl, validateContentUpload } from "@/lib/upload-rules";
import { parseExamResultFileBuffer } from "@/server/exam-result-parser";

describe("exam results parsing & validation", () => {
  it("parses wide student summary CSV sheets and pairs subject Marks/Grade columns", () => {
    const csv = [
      "S.No,Roll No,Student Name,Mathematics,Data Structures Marks,Data Structures Grade,SGPA,CGPA,Percentage,Status",
      "1, 257r1a6701 ,Aarav Sharma,88/100,82,A+,8.95,8.72,85%,PASS",
      "2,257R1A6702,Diya Reddy,31,F,F,5.10,6.20,52%,FAIL",
      ",TOTAL,,,,Average: 7.0,,,",
    ].join("\n");

    const parsed = parseExamResultCsv(csv);
    expect(parsed.detectedFormat).toBe("wide_table");
    expect(parsed.records).toHaveLength(2);

    const first = parsed.records[0];
    expect(first.rollNumber).toBe("257R1A6701");
    expect(first.studentName).toBe("Aarav Sharma");
    expect(first.sgpa).toBe("8.95");
    expect(first.cgpa).toBe("8.72");
    expect(first.percentage).toBe("85%");
    expect(first.overallStatus).toBe("PASS");
    expect(first.subjects).toHaveLength(2);
    expect(first.subjects[0]).toMatchObject({
      subjectName: "Mathematics",
      totalMarks: "88",
      maxMarks: "100",
    });
    expect(first.subjects[1]).toMatchObject({
      subjectName: "Data Structures",
      totalMarks: "82",
      grade: "A+",
    });

    const second = parsed.records[1];
    expect(second.rollNumber).toBe("257R1A6702");
    expect(second.overallStatus).toBe("FAIL");
  });

  it("groups subject-per-row college result sheets by normalized roll number", () => {
    const tsv = [
      "HTNO\tName\tSub Code\tSubject Name\tInternal\tExternal\tTotal\tGrade\tCredits\tResult\tSGPA",
      "257R1A6710\tKiran Rao\tCS301PC\tOperating Systems\t24\t58\t82\tA+\t4\tP\t8.60",
      "257R1A 6710\tKiran Rao\tCS302PC\tDBMS\t22\t50\t72\tA\t3\tP\t8.60",
      "257R1A6711\tMeera Nair\tCS301PC\tOperating Systems\t18\t40\t58\tB+\t4\tP\t6.40",
      "257R1A6711\tMeera Nair\tCS302PC\tDBMS\t12\t18\t30\tF\t0\tF\t6.40",
    ].join("\n");

    const parsed = parseExamResultCsv(tsv);
    expect(parsed.detectedFormat).toBe("subject_rows");
    expect(parsed.records).toHaveLength(2);

    expect(parsed.records[0].rollNumber).toBe("257R1A6710");
    expect(parsed.records[0].subjects).toHaveLength(2);
    expect(parsed.records[0].overallStatus).toBe("PASS");
    expect(parsed.records[0].sgpa).toBe("8.60");

    expect(parsed.records[1].rollNumber).toBe("257R1A6711");
    expect(parsed.records[1].subjects).toHaveLength(2);
    expect(parsed.records[1].overallStatus).toBe("FAIL");
  });

  it("parses plain text result blocks and inline SGPA/PASS metrics", () => {
    const text = [
      "CMR Technical Campus - II Year Sem 3 Results",
      "257R1A6705 | Rohan Verma | SGPA: 8.85 | CGPA: 8.50 | PASS",
      "CS301 Data Structures 24 56 80 A+ PASS",
      "257R1A6706  Sneha Patel  SGPA: 7.40  PASS",
    ].join("\n");

    const parsed = parseExamResultPlainText(text);
    expect(parsed.records).toHaveLength(2);
    expect(parsed.records[0].rollNumber).toBe("257R1A6705");
    expect(parsed.records[0].sgpa).toBe("8.85");
    expect(parsed.records[0].subjects).toHaveLength(1);
    expect(parsed.records[1].rollNumber).toBe("257R1A6706");
    expect(parsed.records[1].sgpa).toBe("7.40");
  });

  it("extracts exam results from real XLSX and DOCX files and compressed PDF streams", async () => {
    // 1. Minimal valid XLSX workbook
    const xlsxZip = new JSZip();
    xlsxZip.file(
      "xl/sharedStrings.xml",
      `<sst><si><t>Roll No</t></si><si><t>Student Name</t></si><si><t>SGPA</t></si><si><t>Status</t></si><si><t>257R1A6721</t></si><si><t>Lakshmi Menon</t></si><si><t>PASS</t></si></sst>`
    );
    xlsxZip.file(
      "xl/worksheets/sheet1.xml",
      `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
        <row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>9.15</v></c><c r="D2" t="s"><v>6</v></c></row>
      </sheetData></worksheet>`
    );
    const xlsxBuffer = await xlsxZip.generateAsync({ type: "nodebuffer" });
    const parsedXlsx = await parseExamResultFileBuffer({
      fileName: "sem3_results.xlsx",
      buffer: xlsxBuffer,
    });
    expect(parsedXlsx.records).toHaveLength(1);
    expect(parsedXlsx.records[0]).toMatchObject({
      rollNumber: "257R1A6721",
      studentName: "Lakshmi Menon",
      sgpa: "9.15",
      overallStatus: "PASS",
    });

    // 2. Minimal valid DOCX table
    const docxZip = new JSZip();
    docxZip.file(
      "word/document.xml",
      `<w:document><w:body><w:tbl>
        <w:tr><w:tc><w:p><w:r><w:t>HTNO</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>CGPA</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Result</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>257R1A6731</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Vikram Das</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>8.42</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>PASS</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl></w:body></w:document>`
    );
    const docxBuffer = await docxZip.generateAsync({ type: "nodebuffer" });
    const parsedDocx = await parseExamResultFileBuffer({
      fileName: "sem3_results.docx",
      buffer: docxBuffer,
    });
    expect(parsedDocx.records).toHaveLength(1);
    expect(parsedDocx.records[0]).toMatchObject({
      rollNumber: "257R1A6731",
      studentName: "Vikram Das",
      cgpa: "8.42",
      overallStatus: "PASS",
    });

    // 3. Minimal compressed PDF text stream
    const contentStream = [
      "BT",
      "/F1 12 Tf",
      "50 750 Td",
      "(Roll No   Name   SGPA   Result) Tj",
      "0 -18 Td",
      "(257R1A6741   Ananya Roy   9.02   PASS) Tj",
      "ET",
    ].join("\n");
    const deflated = zlib.deflateSync(Buffer.from(contentStream, "latin1"));
    const pdfBuffer = Buffer.concat([
      Buffer.from(
        `%PDF-1.4\n1 0 obj\n<< /Length ${deflated.length} /Filter /FlateDecode >>\nstream\n`,
        "latin1"
      ),
      deflated,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);
    const parsedPdf = await parseExamResultFileBuffer({
      fileName: "sem3_results.pdf",
      buffer: pdfBuffer,
    });
    expect(parsedPdf.records).toHaveLength(1);
    expect(parsedPdf.records[0].rollNumber).toBe("257R1A6741");
    expect(parsedPdf.records[0].sgpa).toBe("9.02");

    // 4. Positioned per-cell BT...Tm...ET PDF table + ToUnicode CMap defined AFTER content stream
    const cellPdfContent = [
      "BT 1 0 0 1 40 720 Tm (HTNO) Tj ET",
      "BT 1 0 0 1 160 720 Tm (Student Name) Tj ET",
      "BT 1 0 0 1 320 720 Tm (SGPA) Tj ET",
      "BT 1 0 0 1 420 720 Tm (Status) Tj ET",
      "BT 1 0 0 1 40 695 Tm <000100020003> Tj ET",
      "BT 1 0 0 1 160 695 Tm (Karthik Rao) Tj ET",
      "BT 1 0 0 1 320 695 Tm (8.75) Tj ET",
      "BT 1 0 0 1 420 695 Tm (PASS) Tj ET",
    ].join("\n");
    const lateCmap = [
      "beginbfrange",
      "<0001> <0003> [<0032> <0035> <00370052003100410036003700350035>]",
      "endbfrange",
    ].join("\n");
    const cellDeflated = zlib.deflateSync(Buffer.from(cellPdfContent, "latin1"));
    const cmapDeflated = zlib.deflateSync(Buffer.from(lateCmap, "latin1"));
    const positionedPdf = Buffer.concat([
      Buffer.from(
        `%PDF-1.4\n1 0 obj\n<< /Length ${cellDeflated.length} /Filter /FlateDecode >>\nstream\n`,
        "latin1"
      ),
      cellDeflated,
      Buffer.from(
        `\nendstream\nendobj\n2 0 obj\n<< /Length ${cmapDeflated.length} /Filter /FlateDecode >>\nstream\n`,
        "latin1"
      ),
      cmapDeflated,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);
    const parsedPositioned = await parseExamResultFileBuffer({
      fileName: "table_cells.pdf",
      buffer: positionedPdf,
    });
    expect(parsedPositioned.records).toHaveLength(1);
    expect(parsedPositioned.records[0]).toMatchObject({
      rollNumber: "257R1A6755",
      studentName: "Karthik Rao",
      sgpa: "8.75",
      overallStatus: "PASS",
    });

    // 5. Rotated headers + tight kerning (-210) + per-font CMap resource links
    const rotatedPdfContent = [
      "/F1 10 Tf",
      "BT 1 0 0 1 40 700 Tm [(S) -210 (.) -210 (No)] TJ ET",
      "BT 1 0 0 1 110 700 Tm [(H) -210 (T) -210 (N) -210 (O)] TJ ET",
      "BT 0 1 -1 0 240 700 Tm (25CS204ES - Data Structures) Tj ET",
      "BT 1 0 0 1 40 675 Tm [(1)] TJ ET",
      "BT 1 0 0 1 110 675 Tm [(2) -210 (5) -210 (7) -210 (R) -210 (1A) -210 (6) -210 (6) -210 (R) -210 (4)] TJ ET",
      "BT 1 0 0 1 240 675 Tm [(3) -210 (6)] TJ ET",
    ].join("\n");
    const rotDeflated = zlib.deflateSync(Buffer.from(rotatedPdfContent, "latin1"));
    const rotPdf = Buffer.concat([
      Buffer.from(
        `%PDF-1.4\n1 0 obj\n<< /Length ${rotDeflated.length} /Filter /FlateDecode >>\nstream\n`,
        "latin1"
      ),
      rotDeflated,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);
    const parsedRotated = await parseExamResultFileBuffer({
      fileName: "rotated_internal.pdf",
      buffer: rotPdf,
    });
    expect(parsedRotated.records).toHaveLength(1);
    expect(parsedRotated.records[0].rollNumber).toBe("257R1A66R4");
    expect(parsedRotated.records[0].subjects).toHaveLength(1);
    expect(parsedRotated.records[0].subjects[0]).toMatchObject({
      subjectCode: "25CS204ES",
      subjectName: "Data Structures",
      totalMarks: "36",
    });
  });

  it("extracts subject codes and names, drops serial-number columns, enriches from catalog, and remaps columns", () => {
    expect(extractSubjectCodeAndName("25CS204ES - Data Structures")).toEqual({
      subjectCode: "25CS204ES",
      subjectName: "Data Structures",
    });
    expect(
      extractSubjectCodeAndName("2 5 C S 2 0 4 E S - Data Structures")
    ).toEqual({
      subjectCode: "25CS204ES",
      subjectName: "Data Structures",
    });
    expect(extractSubjectCodeAndName("Basic Electronics (25EC205ES)")).toEqual({
      subjectCode: "25EC205ES",
      subjectName: "Basic Electronics",
    });

    // Headerless rows with Column 1 as S.No (1, 2, 3) and spaced digits should ignore Column 1
    const headerless = parseExamResultMatrix([
      ["1", "2 5 7 R 1 A 6 6 0 1", "3 0", "3 6"],
      ["2", "2 5 7 R 1 A 6 6 0 2", "2 8", "3 4"],
      ["3", "2 5 7 R 1 A 6 6 R 4", "1 3", "1 9"],
    ]);
    expect(headerless.records).toHaveLength(3);
    expect(headerless.records[2].rollNumber).toBe("257R1A66R4");
    expect(headerless.records[2].subjects).toHaveLength(2);
    expect(headerless.records[2].subjects.map((s) => s.totalMarks)).toEqual([
      "13",
      "19",
    ]);

    // Catalog enrichment fills missing Subject Name from Subject Code
    const codeOnly = parseExamResultCsv(
      "HTNO,25CS204ES,Engineering Chemistry\n257R1A66R4,36,34"
    );
    const enriched = enrichExamResultSubjectsWithCatalog(codeOnly.records, [
      { code: "25CS204ES", name: "Data Structures" },
      { code: "25CH202BS", name: "Engineering Chemistry" },
    ]);
    expect(enriched[0].subjects[0]).toMatchObject({
      subjectCode: "25CS204ES",
      subjectName: "Data Structures",
      totalMarks: "36",
    });
    expect(enriched[0].subjects[1]).toMatchObject({
      subjectCode: "25CH202BS",
      subjectName: "Engineering Chemistry",
      totalMarks: "34",
    });

    // Batch subject mapping can drop Column 1 and name Column 3 / Column 4
    const remapped = applySubjectMappingsToRecords(
      [
        {
          rollNumber: "257R1A66R4",
          studentName: null,
          subjects: [
            {
              subjectCode: null,
              subjectName: "Column 1",
              internalMarks: null,
              externalMarks: null,
              totalMarks: "250",
              maxMarks: null,
              grade: null,
              credits: null,
              status: null,
            },
            {
              subjectCode: null,
              subjectName: "Column 3",
              internalMarks: null,
              externalMarks: null,
              totalMarks: "13",
              maxMarks: null,
              grade: null,
              credits: null,
              status: null,
            },
          ],
          totalMarks: null,
          maxMarks: null,
          percentage: null,
          sgpa: null,
          cgpa: null,
          overallGrade: null,
          overallStatus: null,
          remarks: null,
        },
      ],
      [
        {
          fromSubjectName: "Column 1",
          fromSubjectCode: null,
          subjectCode: null,
          subjectName: "Column 1",
          remove: true,
        },
        {
          fromSubjectName: "Column 3",
          fromSubjectCode: null,
          subjectCode: "25CS204ES",
          subjectName: "Data Structures",
          remove: false,
        },
      ]
    );
    expect(remapped[0].subjects).toHaveLength(1);
    expect(remapped[0].subjects[0]).toMatchObject({
      subjectCode: "25CS204ES",
      subjectName: "Data Structures",
      totalMarks: "13",
    });

    // Multi-section PDF rows with a short banner row at rows[0] should NOT truncate later columns
    const multiSection = parseExamResultMatrix([
      ["CMR TECHNICAL CAMPUS"],
      ["S.No", "HTNO", "25MA201BS", "25CH202BS", "25CS204ES", "25EC205ES"],
      ["1", "257R1A66R4", "32", "29", "36", "34"],
      ["S.No", "HTNO", "25EN203HS"],
      ["1", "257R1A66R4", "38"],
    ]);
    expect(multiSection.records).toHaveLength(1);
    expect(multiSection.records[0].subjects.map((s) => s.subjectCode)).toEqual([
      "25MA201BS",
      "25CH202BS",
      "25CS204ES",
      "25EC205ES",
      "25EN203HS",
    ]);

    // Headerless matrix where rows[0] only has 2 banner tokens keeps all 5 student columns
    const headerlessWide = parseExamResultMatrix([
      ["EXAM", "RESULTS"],
      ["1", "257R1A66R4", "30", "31", "36"],
      ["2", "257R1A66R5", "28", "29", "33"],
      ["3", "257R1A66R6", "35", "34", "39"],
    ]);
    expect(headerlessWide.records[0].subjects.map((s) => s.totalMarks)).toEqual([
      "30",
      "31",
      "36",
    ]);

    // Fallback header inference above first roll-number row recovers headers when bestScore < 10
    const nonStandardRollHeader = parseExamResultMatrix([
      ["CMR TECHNICAL CAMPUS - AUTONOMOUS"],
      ["Sl", "Regd Id", "25MA201BS", "25CH202BS"],
      ["1", "257R1A66R4", "22", "24"],
      ["2", "257R1A66R5", "20", "19"],
      ["3", "257R1A66R6", "23", "25"],
    ]);
    expect(nonStandardRollHeader.records).toHaveLength(3);
    expect(nonStandardRollHeader.records[0].rollNumber).toBe("257R1A66R4");
    expect(nonStandardRollHeader.records[0].subjects).toHaveLength(2);
    expect(nonStandardRollHeader.records[0].subjects[0]).toMatchObject({
      subjectCode: "25MA201BS",
      totalMarks: "22",
    });
    expect(nonStandardRollHeader.records[0].subjects[1]).toMatchObject({
      subjectCode: "25CH202BS",
      totalMarks: "24",
    });

    // College banner row directly above first roll row is NOT promoted to a subject header
    const bannerOnlyAboveRows = parseExamResultMatrix([
      ["CMR Technical Campus", "CSM Department", "II Year Results"],
      ["257R1A66R4", "22", "24"],
    ]);
    expect(bannerOnlyAboveRows.records[0].subjects[0]?.subjectName).toBe(
      "Column 2"
    );

    // Wrapped two-row header merges subject code on top with full subject title below
    const wrappedTwoRowHeaders = parseExamResultMatrix([
      ["S.No", "HTNO", "25MA201BS", "25CH202BS"],
      ["", "", "ODE & Vector Calculus", "Engineering Chemistry"],
      ["1", "257R1A6601", "27", "17"],
    ]);
    expect(wrappedTwoRowHeaders.records).toHaveLength(1);
    expect(wrappedTwoRowHeaders.records[0].subjects).toHaveLength(2);
    expect(wrappedTwoRowHeaders.records[0].subjects[0]).toMatchObject({
      subjectCode: "25MA201BS",
      subjectName: "ODE & Vector Calculus",
      totalMarks: "27",
    });
    expect(wrappedTwoRowHeaders.records[0].subjects[1]).toMatchObject({
      subjectCode: "25CH202BS",
      subjectName: "Engineering Chemistry",
      totalMarks: "17",
    });
  });

  it("extracts 90-degree rotated multi-part subject headers via PDF transform matrix", async () => {
    const streamText = [
      "BT /F1 9 Tf",
      "1 0 0 1 40 650 Tm (S.No) Tj",
      "1 0 0 1 90 650 Tm (HTNO) Tj",
      "0 1 -1 0 200 650 Tm (25MA201BS) Tj",
      "0 1 -1 0 200 710 Tm (MATHS) Tj",
      "0 1 -1 0 250 650 Tm (25CH202BS) Tj",
      "0 1 -1 0 250 710 Tm (CHEMISTRY) Tj",
      "1 0 0 1 40 620 Tm (1) Tj",
      "1 0 0 1 90 620 Tm (257R1A6601) Tj",
      "1 0 0 1 200 620 Tm (27) Tj",
      "1 0 0 1 250 620 Tm (17) Tj",
      "1 0 0 1 40 605 Tm (2) Tj",
      "1 0 0 1 90 605 Tm (257R1A6602) Tj",
      "1 0 0 1 200 605 Tm (38) Tj",
      "1 0 0 1 250 605 Tm (36) Tj",
      "1 0 0 1 40 590 Tm (3) Tj",
      "1 0 0 1 90 590 Tm (257R1A6603) Tj",
      "1 0 0 1 200 590 Tm (39) Tj",
      "1 0 0 1 250 590 Tm (37) Tj",
      "ET",
    ].join("\n");
    const streamBuf = Buffer.from(streamText, "latin1");
    const objs = [
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
      "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
      `4 0 obj\n<< /Length ${streamBuf.length} >>\nstream\n${streamText}\nendstream\nendobj\n`,
      "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ];
    let pdfRaw = "%PDF-1.4\n";
    const offsets = [0];
    for (const obj of objs) {
      offsets.push(Buffer.byteLength(pdfRaw, "latin1"));
      pdfRaw += obj;
    }
    const xrefOffset = Buffer.byteLength(pdfRaw, "latin1");
    pdfRaw += `xref\n0 6\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((n) => `${String(n).padStart(10, "0")} 00000 n \n`)
      .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    const parsed = await parseExamResultFileBuffer({
      fileName: "rotated_multi_col.pdf",
      buffer: Buffer.from(pdfRaw, "latin1"),
    });
    expect(parsed.records).toHaveLength(3);
    expect(parsed.records[0].rollNumber).toBe("257R1A6601");
    expect(parsed.records[0].subjects).toHaveLength(2);
    expect(parsed.records[0].subjects[0]).toMatchObject({
      subjectCode: "25MA201BS",
      subjectName: "MATHS",
      totalMarks: "27",
    });
    expect(parsed.records[0].subjects[1]).toMatchObject({
      subjectCode: "25CH202BS",
      subjectName: "CHEMISTRY",
      totalMarks: "17",
    });
  });

  it("filters out non-roll labels and dedupes records cleanly", () => {
    expect(looksLikeRollNumber("12")).toBe(false);
    expect(looksLikeRollNumber("SEM1")).toBe(false);
    expect(looksLikeRollNumber("TOTAL")).toBe(false);
    expect(looksLikeRollNumber("257R1A6701")).toBe(true);

    const deduped = dedupeParsedExamResultRows([
      {
        rollNumber: " 257r1a6701 ",
        studentName: "Aarav",
        subjects: [
          {
            subjectCode: "CS301",
            subjectName: "OS",
            internalMarks: null,
            externalMarks: null,
            totalMarks: "80",
            maxMarks: "100",
            grade: "A+",
            credits: null,
            status: "PASS",
          },
        ],
        totalMarks: null,
        maxMarks: null,
        percentage: null,
        sgpa: "8.8",
        cgpa: null,
        overallGrade: null,
        overallStatus: "PASS",
        remarks: null,
      },
      {
        rollNumber: "257R1A6701",
        studentName: null,
        subjects: [
          {
            subjectCode: "CS301",
            subjectName: "OS",
            internalMarks: null,
            externalMarks: null,
            totalMarks: "80",
            maxMarks: "100",
            grade: "A+",
            credits: null,
            status: "PASS",
          },
          {
            subjectCode: "CS302",
            subjectName: "DBMS",
            internalMarks: null,
            externalMarks: null,
            totalMarks: "75",
            maxMarks: "100",
            grade: "A",
            credits: null,
            status: "PASS",
          },
        ],
        totalMarks: "450",
        maxMarks: null,
        percentage: null,
        sgpa: null,
        cgpa: "8.5",
        overallGrade: null,
        overallStatus: null,
        remarks: null,
      },
    ]);

    expect(deduped).toHaveLength(1);
    expect(deduped[0].rollNumber).toBe("257R1A6701");
    expect(deduped[0].subjects).toHaveLength(2);
    expect(deduped[0].cgpa).toBe("8.5");
  });

  it("enforces privacy barrier blocking students/CRs from exam result documents and validates upload rules", () => {
    const studentAuthority = {
      organizationId: "org_1",
      scopeType: "SECTION" as const,
      scopeId: "sec_a",
      permissions: ["VIEW_CONTENT", "SUBMIT_PPT"],
    };
    const crAuthority = {
      organizationId: "org_1",
      scopeType: "SECTION" as const,
      scopeId: "sec_a",
      permissions: ["VIEW_CONTENT", "UPLOAD_CONTENT"],
    };
    const deptFacultyAuthority = {
      organizationId: "org_1",
      scopeType: "DEPARTMENT" as const,
      scopeId: "dept_csm",
      permissions: ["VIEW_CONTENT", "UPLOAD_CONTENT", "MANAGE_SCHEDULES"],
    };

    expect(canViewUploadedExamResultDocuments("Student", studentAuthority)).toBe(false);
    expect(canViewUploadedExamResultDocuments("CR", crAuthority)).toBe(false);
    expect(
      canViewUploadedExamResultDocuments("Faculty", deptFacultyAuthority)
    ).toBe(true);

    expect(
      canUploadExamResultDocuments("CR", crAuthority, {
        organizationId: "org_1",
        departmentId: "dept_csm",
        sectionId: "sec_a",
      })
    ).toBe(false);

    expect(
      canUploadExamResultDocuments("Faculty", deptFacultyAuthority, {
        organizationId: "org_1",
        departmentId: "dept_csm",
        yearId: "yr_2",
      })
    ).toBe(true);

    expect(
      canUploadExamResultDocuments("Faculty", deptFacultyAuthority, {
        organizationId: "org_1",
        departmentId: "dept_ece",
        yearId: "yr_2",
      })
    ).toBe(false);

    expect(
      validateContentUpload({
        contentType: "EXAM_RESULT_DOCUMENT",
        fileName: "results.csv",
        mimeType: "text/csv",
        sizeBytes: 2048,
        maxUploadMb: 25,
      })
    ).toEqual({ valid: true });

    expect(
      validateContentUpload({
        contentType: "EXAM_RESULT_DOCUMENT",
        fileName: "malware.exe",
        mimeType: "application/octet-stream",
        sizeBytes: 2048,
        maxUploadMb: 25,
      }).valid
    ).toBe(false);

    expect(isValidOrgStorageUrl("org_1", "local://orgs/org_1/res.xlsx")).toBe(true);
    expect(isValidOrgStorageUrl("org_1", "local://orgs/org_2/res.xlsx")).toBe(false);
    expect(isValidOrgStorageUrl("org_1", "local://orgs/org_1/../secret")).toBe(false);
  });
});
