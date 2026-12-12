import { describe, expect, it } from "vitest";
import {
  parseMultipleDepartments,
  parseMultipleSections,
  parseMultipleSubjects,
  parseMultipleYears,
} from "@/lib/batch-input";

describe("Batch creation input parsers", () => {
  it("parses single or multiple departments with optional full names", () => {
    expect(
      parseMultipleDepartments(
        "CSM - Computer Science & Engineering (AI & ML)\nCSD: Data Science\nCSE, csm"
      )
    ).toEqual([
      { code: "CSM", name: "Computer Science & Engineering (AI & ML)" },
      { code: "CSD", name: "Data Science" },
      { code: "CSE", name: "CSE" },
    ]);
  });

  it("parses year ranges and discrete year labels", () => {
    expect(parseMultipleYears("1-4")).toEqual([
      { yearNumber: 1, label: "1 year" },
      { yearNumber: 2, label: "2 year" },
      { yearNumber: 3, label: "3 year" },
      { yearNumber: 4, label: "4 year" },
    ]);

    expect(parseMultipleYears("3, 1, 2nd Year, 3")).toEqual([
      { yearNumber: 1, label: "1 year" },
      { yearNumber: 2, label: "2nd Year" },
      { yearNumber: 3, label: "3 year" },
    ]);
  });

  it("parses and deduplicates multiple sections", () => {
    expect(
      parseMultipleSections("csd-a, CSD-B\ncsd-c; CSD-A, csd-d")
    ).toEqual(["CSD-A", "CSD-B", "CSD-C", "CSD-D"]);
  });

  it("parses multiple subjects with optional codes", () => {
    expect(
      parseMultipleSubjects(
        "CS201: Data Structures\nDBMS (CS202), Operating Systems\nCS203 - Computer Networks\nData Structures"
      )
    ).toEqual([
      { name: "Data Structures", code: "CS201" },
      { name: "DBMS", code: "CS202" },
      { name: "Operating Systems", code: "" },
      { name: "Computer Networks", code: "CS203" },
    ]);
  });
});
