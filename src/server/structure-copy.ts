import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import {
  resolveMappedSemester,
  type SemesterDescriptor,
  type StructureCopySourceType,
  type StructureCopyTargetType,
} from "@/lib/structure-copy";
import { AppError } from "@/server/errors";
import { ensureSemestersForYear } from "@/server/semesters";

type TxClient = Prisma.TransactionClient;

export interface CopyStructureInput {
  organizationId: string;
  actorUserId: string;
  sourceType: StructureCopySourceType;
  sourceId: string;
  targetType: StructureCopyTargetType;
  targetId: string;
  targetName?: string;
  targetCode?: string;
  targetYearNumber?: number;
}

export interface CopyStructureSummary {
  createdRegulations: number;
  createdDepartments: number;
  createdBatches: number;
  createdYears: number;
  createdSections: number;
  createdSubjects: number;
  targetId: string;
  description: string;
}

type SourceSectionWithSubjects = {
  id: string;
  name: string;
  subjects: Array<{
    name: string;
    code: string | null;
    description: string | null;
    maxTeamSize: number | null;
    semesterNumber: number;
    faculty: Array<{ userId: string }>;
  }>;
};

type SourceYearTree = {
  id: string;
  yearNumber: number;
  label: string;
  semesters: SemesterDescriptor[];
  sections: SourceSectionWithSubjects[];
};

const SECTION_CLONE_INCLUDE = {
  subjects: {
    where: { archivedAt: null },
    include: { faculty: { select: { userId: true } } },
  },
} satisfies Prisma.SectionInclude;

const YEAR_CLONE_INCLUDE = {
  semesters: {
    where: { archivedAt: null },
    orderBy: { semesterNumber: "asc" as const },
    select: { id: true, semesterNumber: true, label: true },
  },
  sections: {
    where: { archivedAt: null },
    orderBy: { name: "asc" as const },
    include: SECTION_CLONE_INCLUDE,
  },
} satisfies Prisma.YearInclude;

async function cloneSubjectsIntoSection(
  tx: TxClient,
  params: {
    organizationId: string;
    actorUserId: string;
    subjects: SourceSectionWithSubjects["subjects"];
    sourceYearSemesters: readonly SemesterDescriptor[];
    targetSectionId: string;
    targetYearSemesters: readonly SemesterDescriptor[];
  }
): Promise<number> {
  if (params.subjects.length === 0) return 0;

  const existingSubjects = await tx.subject.findMany({
    where: { sectionId: params.targetSectionId },
    select: { name: true },
  });
  const usedNames = new Set(existingSubjects.map((s) => s.name.toLowerCase()));

  let created = 0;
  for (const subj of params.subjects) {
    if (usedNames.has(subj.name.toLowerCase())) continue;
    usedNames.add(subj.name.toLowerCase());

    const mappedSem = resolveMappedSemester(
      subj.semesterNumber,
      params.sourceYearSemesters,
      params.targetYearSemesters
    );

    await tx.subject.create({
      data: {
        organizationId: params.organizationId,
        sectionId: params.targetSectionId,
        semesterId: mappedSem?.id ?? null,
        semesterNumber: mappedSem?.semesterNumber ?? subj.semesterNumber,
        name: subj.name,
        code: subj.code,
        description: subj.description,
        maxTeamSize: subj.maxTeamSize,
        createdById: params.actorUserId,
        ...(subj.faculty.length > 0
          ? {
              faculty: {
                createMany: {
                  data: subj.faculty.map((f) => ({ userId: f.userId })),
                  skipDuplicates: true,
                },
              },
            }
          : {}),
      },
    });
    created += 1;
  }

  return created;
}

async function mergeSectionsIntoYear(
  tx: TxClient,
  params: {
    organizationId: string;
    actorUserId: string;
    sourceSections: readonly SourceSectionWithSubjects[];
    sourceYearSemesters: readonly SemesterDescriptor[];
    targetYearId: string;
    targetYearNumber: number;
  }
): Promise<{ createdSections: number; createdSubjects: number }> {
  const targetYearSemesters = await ensureSemestersForYear(
    tx,
    params.targetYearId,
    params.targetYearNumber
  );

  const existingSections = await tx.section.findMany({
    where: { yearId: params.targetYearId },
    select: { id: true, name: true, archivedAt: true },
  });
  const byUpperName = new Map(
    existingSections.map((s) => [s.name.toUpperCase(), s])
  );

  let createdSections = 0;
  let createdSubjects = 0;

  for (const srcSec of params.sourceSections) {
    const normalizedName = srcSec.name.trim().toUpperCase();
    const existing = byUpperName.get(normalizedName);

    let targetSectionId: string;
    if (!existing) {
      const created = await tx.section.create({
        data: { yearId: params.targetYearId, name: normalizedName },
        select: { id: true },
      });
      targetSectionId = created.id;
      createdSections += 1;
      byUpperName.set(normalizedName, {
        id: created.id,
        name: normalizedName,
        archivedAt: null,
      });
    } else if (!existing.archivedAt) {
      targetSectionId = existing.id;
    } else {
      continue;
    }

    createdSubjects += await cloneSubjectsIntoSection(tx, {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      subjects: srcSec.subjects,
      sourceYearSemesters: params.sourceYearSemesters,
      targetSectionId,
      targetYearSemesters,
    });
  }

  return { createdSections, createdSubjects };
}

async function createOrMergeYearInBatch(
  tx: TxClient,
  params: {
    organizationId: string;
    actorUserId: string;
    sourceYear: SourceYearTree;
    targetBatchId: string;
    yearNumberOverride?: number;
  }
): Promise<{
  yearId: string;
  createdYears: number;
  createdSections: number;
  createdSubjects: number;
}> {
  const targetYearNumber =
    params.yearNumberOverride ?? params.sourceYear.yearNumber;

  const existingYear = await tx.year.findUnique({
    where: {
      batchId_yearNumber: {
        batchId: params.targetBatchId,
        yearNumber: targetYearNumber,
      },
    },
    select: { id: true, archivedAt: true },
  });

  if (existingYear && existingYear.archivedAt) {
    return {
      yearId: existingYear.id,
      createdYears: 0,
      createdSections: 0,
      createdSubjects: 0,
    };
  }

  let targetYearId: string;
  let createdYears = 0;

  if (existingYear) {
    targetYearId = existingYear.id;
  } else {
    const created = await tx.year.create({
      data: {
        batchId: params.targetBatchId,
        yearNumber: targetYearNumber,
        label: params.sourceYear.label,
      },
      select: { id: true },
    });
    targetYearId = created.id;
    createdYears = 1;
  }

  const merged = await mergeSectionsIntoYear(tx, {
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    sourceSections: params.sourceYear.sections,
    sourceYearSemesters: params.sourceYear.semesters,
    targetYearId,
    targetYearNumber,
  });

  return {
    yearId: targetYearId,
    createdYears,
    createdSections: merged.createdSections,
    createdSubjects: merged.createdSubjects,
  };
}

async function cloneBatchIntoDepartment(
  tx: TxClient,
  params: {
    organizationId: string;
    actorUserId: string;
    sourceYears: readonly SourceYearTree[];
    batchName: string;
    startYear: number | null;
    endYear: number | null;
    targetDepartmentId: string;
  }
): Promise<{
  batchId: string;
  createdBatches: number;
  createdYears: number;
  createdSections: number;
  createdSubjects: number;
}> {
  const existing = await tx.batch.findFirst({
    where: {
      departmentId: params.targetDepartmentId,
      name: { equals: params.batchName, mode: "insensitive" },
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(
      409,
      `Batch "${params.batchName}" already exists in the target department.`
    );
  }

  const yearsMatch = params.batchName.match(/(\d{4})\D+(\d{4})/);
  const parsedStart = yearsMatch ? Number(yearsMatch[1]) : params.startYear;
  const parsedEnd = yearsMatch ? Number(yearsMatch[2]) : params.endYear;

  const newBatch = await tx.batch.create({
    data: {
      departmentId: params.targetDepartmentId,
      name: params.batchName,
      startYear: parsedStart ?? null,
      endYear: parsedEnd ?? null,
    },
    select: { id: true },
  });

  let createdYears = 0;
  let createdSections = 0;
  let createdSubjects = 0;

  for (const yr of params.sourceYears) {
    const res = await createOrMergeYearInBatch(tx, {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      sourceYear: yr,
      targetBatchId: newBatch.id,
    });
    createdYears += res.createdYears;
    createdSections += res.createdSections;
    createdSubjects += res.createdSubjects;
  }

  return {
    batchId: newBatch.id,
    createdBatches: 1,
    createdYears,
    createdSections,
    createdSubjects,
  };
}

export async function copyStructureSubtree(
  input: CopyStructureInput
): Promise<CopyStructureSummary> {
  const prisma = getPrisma();

  if (input.sourceType === "REGULATION" && input.targetType === "ORGANIZATION") {
    const targetName = input.targetName?.trim();
    if (!targetName || targetName.length < 2) {
      throw new AppError(400, "Target regulation name is required.");
    }

    const sourceReg = await prisma.regulation.findFirst({
      where: { id: input.sourceId, organizationId: input.organizationId },
      include: {
        departments: {
          where: { archivedAt: null },
          include: {
            batches: {
              where: { archivedAt: null },
              include: {
                years: {
                  where: { archivedAt: null },
                  include: YEAR_CLONE_INCLUDE,
                },
              },
            },
          },
        },
      },
    });
    if (!sourceReg) {
      throw new AppError(404, "Source regulation not found.");
    }

    const conflict = await prisma.regulation.findFirst({
      where: {
        organizationId: input.organizationId,
        name: { equals: targetName, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (conflict) {
      throw new AppError(409, `Regulation "${targetName}" already exists.`);
    }

    return prisma.$transaction(async (tx) => {
      const newReg = await tx.regulation.create({
        data: { organizationId: input.organizationId, name: targetName },
        select: { id: true },
      });

      let createdDepartments = 0;
      let createdBatches = 0;
      let createdYears = 0;
      let createdSections = 0;
      let createdSubjects = 0;

      for (const dept of sourceReg.departments) {
        const newDept = await tx.department.create({
          data: {
            regulationId: newReg.id,
            name: dept.name,
            code: dept.code,
          },
          select: { id: true },
        });
        createdDepartments += 1;

        for (const batch of dept.batches) {
          const batchRes = await cloneBatchIntoDepartment(tx, {
            organizationId: input.organizationId,
            actorUserId: input.actorUserId,
            sourceYears: batch.years,
            batchName: batch.name,
            startYear: batch.startYear,
            endYear: batch.endYear,
            targetDepartmentId: newDept.id,
          });
          createdBatches += batchRes.createdBatches;
          createdYears += batchRes.createdYears;
          createdSections += batchRes.createdSections;
          createdSubjects += batchRes.createdSubjects;
        }
      }

      return {
        createdRegulations: 1,
        createdDepartments,
        createdBatches,
        createdYears,
        createdSections,
        createdSubjects,
        targetId: newReg.id,
        description: `Pasted regulation "${targetName}" (${createdDepartments} departments, ${createdBatches} batches, ${createdYears} years, ${createdSections} sections).`,
      };
    }, { timeout: 20_000 });
  }

  if (input.sourceType === "DEPARTMENT" && input.targetType === "REGULATION") {
    const sourceDept = await prisma.department.findFirst({
      where: {
        id: input.sourceId,
        regulation: { organizationId: input.organizationId },
      },
      include: {
        batches: {
          where: { archivedAt: null },
          include: {
            years: {
              where: { archivedAt: null },
              include: YEAR_CLONE_INCLUDE,
            },
          },
        },
      },
    });
    if (!sourceDept) {
      throw new AppError(404, "Source department not found.");
    }

    const targetCode = (input.targetCode?.trim() || sourceDept.code).toUpperCase();
    const targetName = input.targetName?.trim() || sourceDept.name;

    const conflict = await prisma.department.findUnique({
      where: {
        regulationId_code: {
          regulationId: input.targetId,
          code: targetCode,
        },
      },
      select: { id: true },
    });
    if (conflict) {
      throw new AppError(
        409,
        `Department "${targetCode}" already exists in this regulation.`
      );
    }

    return prisma.$transaction(async (tx) => {
      const newDept = await tx.department.create({
        data: {
          regulationId: input.targetId,
          name: targetName,
          code: targetCode,
        },
        select: { id: true },
      });

      let createdBatches = 0;
      let createdYears = 0;
      let createdSections = 0;
      let createdSubjects = 0;

      for (const batch of sourceDept.batches) {
        const batchRes = await cloneBatchIntoDepartment(tx, {
          organizationId: input.organizationId,
          actorUserId: input.actorUserId,
          sourceYears: batch.years,
          batchName: batch.name,
          startYear: batch.startYear,
          endYear: batch.endYear,
          targetDepartmentId: newDept.id,
        });
        createdBatches += batchRes.createdBatches;
        createdYears += batchRes.createdYears;
        createdSections += batchRes.createdSections;
        createdSubjects += batchRes.createdSubjects;
      }

      return {
        createdRegulations: 0,
        createdDepartments: 1,
        createdBatches,
        createdYears,
        createdSections,
        createdSubjects,
        targetId: newDept.id,
        description: `Pasted department "${targetCode} — ${targetName}" (${createdBatches} batches, ${createdYears} years, ${createdSections} sections).`,
      };
    }, { timeout: 20_000 });
  }

  if (input.sourceType === "BATCH" && input.targetType === "DEPARTMENT") {
    const sourceBatch = await prisma.batch.findFirst({
      where: {
        id: input.sourceId,
        department: { regulation: { organizationId: input.organizationId } },
      },
      include: {
        years: {
          where: { archivedAt: null },
          include: YEAR_CLONE_INCLUDE,
        },
      },
    });
    if (!sourceBatch) {
      throw new AppError(404, "Source batch not found.");
    }

    const batchName = input.targetName?.trim() || sourceBatch.name;

    return prisma.$transaction(async (tx) => {
      const res = await cloneBatchIntoDepartment(tx, {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        sourceYears: sourceBatch.years,
        batchName,
        startYear: sourceBatch.startYear,
        endYear: sourceBatch.endYear,
        targetDepartmentId: input.targetId,
      });

      return {
        createdRegulations: 0,
        createdDepartments: 0,
        createdBatches: res.createdBatches,
        createdYears: res.createdYears,
        createdSections: res.createdSections,
        createdSubjects: res.createdSubjects,
        targetId: res.batchId,
        description: `Pasted batch "${batchName}" (${res.createdYears} years, ${res.createdSections} sections, ${res.createdSubjects} subjects).`,
      };
    });
  }

  if (input.sourceType === "BATCH" && input.targetType === "BATCH") {
    const [sourceBatch, targetBatch] = await Promise.all([
      prisma.batch.findFirst({
        where: {
          id: input.sourceId,
          department: { regulation: { organizationId: input.organizationId } },
        },
        include: {
          years: {
            where: { archivedAt: null },
            include: YEAR_CLONE_INCLUDE,
          },
        },
      }),
      prisma.batch.findFirst({
        where: {
          id: input.targetId,
          department: { regulation: { organizationId: input.organizationId } },
        },
        select: { id: true, name: true },
      }),
    ]);

    if (!sourceBatch || !targetBatch) {
      throw new AppError(404, "Batch not found.");
    }

    return prisma.$transaction(async (tx) => {
      let createdYears = 0;
      let createdSections = 0;
      let createdSubjects = 0;

      for (const yr of sourceBatch.years) {
        const res = await createOrMergeYearInBatch(tx, {
          organizationId: input.organizationId,
          actorUserId: input.actorUserId,
          sourceYear: yr,
          targetBatchId: targetBatch.id,
        });
        createdYears += res.createdYears;
        createdSections += res.createdSections;
        createdSubjects += res.createdSubjects;
      }

      return {
        createdRegulations: 0,
        createdDepartments: 0,
        createdBatches: 0,
        createdYears,
        createdSections,
        createdSubjects,
        targetId: targetBatch.id,
        description: `Pasted structure into "${targetBatch.name}" (+${createdYears} years, +${createdSections} sections, +${createdSubjects} subjects).`,
      };
    }, { timeout: 20_000 });
  }

  if (input.sourceType === "YEAR" && input.targetType === "BATCH") {
    const [sourceYear, targetBatch] = await Promise.all([
      prisma.year.findFirst({
        where: {
          id: input.sourceId,
          batch: {
            department: { regulation: { organizationId: input.organizationId } },
          },
        },
        include: YEAR_CLONE_INCLUDE,
      }),
      prisma.batch.findFirst({
        where: {
          id: input.targetId,
          department: { regulation: { organizationId: input.organizationId } },
        },
        select: { id: true, name: true },
      }),
    ]);

    if (!sourceYear || !targetBatch) {
      throw new AppError(404, "Source year or target batch not found.");
    }

    return prisma.$transaction(async (tx) => {
      const res = await createOrMergeYearInBatch(tx, {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        sourceYear,
        targetBatchId: targetBatch.id,
        yearNumberOverride: input.targetYearNumber,
      });

      return {
        createdRegulations: 0,
        createdDepartments: 0,
        createdBatches: 0,
        createdYears: res.createdYears,
        createdSections: res.createdSections,
        createdSubjects: res.createdSubjects,
        targetId: res.yearId,
        description: `Pasted "${sourceYear.label}" into "${targetBatch.name}" (+${res.createdYears} year, +${res.createdSections} sections, +${res.createdSubjects} subjects).`,
      };
    });
  }

  if (input.sourceType === "YEAR" && input.targetType === "YEAR") {
    const [sourceYear, targetYear] = await Promise.all([
      prisma.year.findFirst({
        where: {
          id: input.sourceId,
          batch: {
            department: { regulation: { organizationId: input.organizationId } },
          },
        },
        include: YEAR_CLONE_INCLUDE,
      }),
      prisma.year.findFirst({
        where: {
          id: input.targetId,
          batch: {
            department: { regulation: { organizationId: input.organizationId } },
          },
        },
        select: { id: true, yearNumber: true, label: true },
      }),
    ]);

    if (!sourceYear || !targetYear) {
      throw new AppError(404, "Year not found.");
    }

    return prisma.$transaction(async (tx) => {
      const merged = await mergeSectionsIntoYear(tx, {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        sourceSections: sourceYear.sections,
        sourceYearSemesters: sourceYear.semesters,
        targetYearId: targetYear.id,
        targetYearNumber: targetYear.yearNumber,
      });

      return {
        createdRegulations: 0,
        createdDepartments: 0,
        createdBatches: 0,
        createdYears: 0,
        createdSections: merged.createdSections,
        createdSubjects: merged.createdSubjects,
        targetId: targetYear.id,
        description: `Pasted sections into "${targetYear.label}" (+${merged.createdSections} sections, +${merged.createdSubjects} subjects).`,
      };
    });
  }

  if (input.sourceType === "SECTION" && input.targetType === "YEAR") {
    const [sourceSection, targetYear] = await Promise.all([
      prisma.section.findFirst({
        where: {
          id: input.sourceId,
          year: {
            batch: {
              department: {
                regulation: { organizationId: input.organizationId },
              },
            },
          },
        },
        include: {
          ...SECTION_CLONE_INCLUDE,
          year: {
            select: {
              semesters: {
                where: { archivedAt: null },
                orderBy: { semesterNumber: "asc" },
                select: { id: true, semesterNumber: true, label: true },
              },
            },
          },
        },
      }),
      prisma.year.findFirst({
        where: {
          id: input.targetId,
          batch: {
            department: { regulation: { organizationId: input.organizationId } },
          },
        },
        select: { id: true, yearNumber: true, label: true },
      }),
    ]);

    if (!sourceSection || !targetYear) {
      throw new AppError(404, "Section or target year not found.");
    }

    const sectionName = (
      input.targetName?.trim() || sourceSection.name
    ).toUpperCase();

    const existing = await prisma.section.findUnique({
      where: {
        yearId_name: { yearId: targetYear.id, name: sectionName },
      },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(
        409,
        `Section "${sectionName}" already exists in ${targetYear.label}.`
      );
    }

    return prisma.$transaction(async (tx) => {
      const targetSemesters = await ensureSemestersForYear(
        tx,
        targetYear.id,
        targetYear.yearNumber
      );

      const newSection = await tx.section.create({
        data: { yearId: targetYear.id, name: sectionName },
        select: { id: true },
      });

      const createdSubjects = await cloneSubjectsIntoSection(tx, {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        subjects: sourceSection.subjects,
        sourceYearSemesters: sourceSection.year.semesters,
        targetSectionId: newSection.id,
        targetYearSemesters: targetSemesters,
      });

      return {
        createdRegulations: 0,
        createdDepartments: 0,
        createdBatches: 0,
        createdYears: 0,
        createdSections: 1,
        createdSubjects,
        targetId: newSection.id,
        description: `Pasted section "${sectionName}" into "${targetYear.label}" (${createdSubjects} subjects).`,
      };
    });
  }

  if (input.sourceType === "SECTION" && input.targetType === "SECTION") {
    const [sourceSection, targetSection] = await Promise.all([
      prisma.section.findFirst({
        where: {
          id: input.sourceId,
          year: {
            batch: {
              department: {
                regulation: { organizationId: input.organizationId },
              },
            },
          },
        },
        include: {
          ...SECTION_CLONE_INCLUDE,
          year: {
            select: {
              semesters: {
                where: { archivedAt: null },
                orderBy: { semesterNumber: "asc" },
                select: { id: true, semesterNumber: true, label: true },
              },
            },
          },
        },
      }),
      prisma.section.findFirst({
        where: {
          id: input.targetId,
          year: {
            batch: {
              department: {
                regulation: { organizationId: input.organizationId },
              },
            },
          },
        },
        select: {
          id: true,
          name: true,
          yearId: true,
          year: { select: { yearNumber: true } },
        },
      }),
    ]);

    if (!sourceSection || !targetSection) {
      throw new AppError(404, "Section not found.");
    }

    return prisma.$transaction(async (tx) => {
      const targetYearSemesters = await ensureSemestersForYear(
        tx,
        targetSection.yearId,
        targetSection.year.yearNumber
      );
      const createdSubjects = await cloneSubjectsIntoSection(tx, {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        subjects: sourceSection.subjects,
        sourceYearSemesters: sourceSection.year.semesters,
        targetSectionId: targetSection.id,
        targetYearSemesters,
      });

      return {
        createdRegulations: 0,
        createdDepartments: 0,
        createdBatches: 0,
        createdYears: 0,
        createdSections: 0,
        createdSubjects,
        targetId: targetSection.id,
        description: `Pasted ${createdSubjects} subjects into "${targetSection.name}".`,
      };
    });
  }

  if (input.sourceType === "SEMESTER" && input.targetType === "SEMESTER") {
    const [sourceSem, targetSem] = await Promise.all([
      prisma.semester.findFirst({
        where: {
          id: input.sourceId,
          year: {
            batch: {
              department: {
                regulation: { organizationId: input.organizationId },
              },
            },
          },
        },
        include: {
          subjects: {
            where: { archivedAt: null },
            include: {
              section: { select: { id: true, name: true } },
              faculty: { select: { userId: true } },
            },
          },
        },
      }),
      prisma.semester.findFirst({
        where: {
          id: input.targetId,
          year: {
            batch: {
              department: {
                regulation: { organizationId: input.organizationId },
              },
            },
          },
        },
        include: {
          year: {
            include: {
              sections: {
                where: { archivedAt: null },
                select: { id: true, name: true },
              },
            },
          },
        },
      }),
    ]);

    if (!sourceSem || !targetSem) {
      throw new AppError(404, "Semester not found.");
    }

    return prisma.$transaction(async (tx) => {
      const targetSectionsByName = new Map(
        targetSem.year.sections.map((s) => [s.name.toUpperCase(), s.id])
      );

      let createdSubjects = 0;
      for (const subj of sourceSem.subjects) {
        const targetSectionId =
          sourceSem.yearId === targetSem.yearId
            ? subj.sectionId
            : targetSectionsByName.get(subj.section.name.toUpperCase()) ??
              targetSem.year.sections[0]?.id;

        if (!targetSectionId) continue;

        const existing = await tx.subject.findUnique({
          where: {
            sectionId_name: { sectionId: targetSectionId, name: subj.name },
          },
          select: { id: true },
        });
        if (existing) continue;

        await tx.subject.create({
          data: {
            organizationId: input.organizationId,
            sectionId: targetSectionId,
            semesterId: targetSem.id,
            semesterNumber: targetSem.semesterNumber,
            name: subj.name,
            code: subj.code,
            description: subj.description,
            maxTeamSize: subj.maxTeamSize,
            createdById: input.actorUserId,
            ...(subj.faculty.length > 0
              ? {
                  faculty: {
                    createMany: {
                      data: subj.faculty.map((f) => ({ userId: f.userId })),
                      skipDuplicates: true,
                    },
                  },
                }
              : {}),
          },
        });
        createdSubjects += 1;
      }

      return {
        createdRegulations: 0,
        createdDepartments: 0,
        createdBatches: 0,
        createdYears: 0,
        createdSections: 0,
        createdSubjects,
        targetId: targetSem.id,
        description: `Pasted ${createdSubjects} subjects into "${targetSem.label}".`,
      };
    });
  }

  throw new AppError(
    400,
    `Cannot paste ${input.sourceType.toLowerCase()} into ${input.targetType.toLowerCase()}.`
  );
}
