import { describe, expect, it } from "vitest";
import {
  resolveMappedSemester,
  suggestCopyLabel,
  suggestNextSectionName,
} from "@/lib/structure-copy";

describe("Structure copy & paste helpers", () => {
  it("maps semesters cleanly within same year and across years", () => {
    const year1Sems = [
      { id: "y1s1", semesterNumber: 1, label: "Semester 1" },
      { id: "y1s2", semesterNumber: 2, label: "Semester 2" },
    ];
    const year2Sems = [
      { id: "y2s3", semesterNumber: 3, label: "Semester 3" },
      { id: "y2s4", semesterNumber: 4, label: "Semester 4" },
    ];

    expect(resolveMappedSemester(1, year1Sems, year1Sems)?.id).toBe("y1s1");
    expect(resolveMappedSemester(2, year1Sems, year1Sems)?.id).toBe("y1s2");
    expect(resolveMappedSemester(1, year1Sems, year2Sems)?.id).toBe("y2s3");
    expect(resolveMappedSemester(2, year1Sems, year2Sems)?.id).toBe("y2s4");
    expect(resolveMappedSemester(1, [], [])).toBeNull();
  });

  it("suggests non-conflicting copy labels and next section letters", () => {
    expect(suggestCopyLabel("R25", ["R24"])).toBe("R25");
    expect(suggestCopyLabel("R25", ["R25"])).toBe("R25 (Copy)");
    expect(suggestCopyLabel("R25", ["R25", "R25 (Copy)"])).toBe("R25 (Copy) 2");

    expect(suggestNextSectionName("CSD-A", "CSD", ["CSD-A", "CSD-B"])).toBe(
      "CSD-C"
    );
    expect(suggestNextSectionName("CSD-E", "CSD", ["CSD-A", "CSD-B"])).toBe(
      "CSD-E"
    );
  });
});
