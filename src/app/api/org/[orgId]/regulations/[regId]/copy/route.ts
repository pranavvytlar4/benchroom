import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  writeAuditLog,
} from "@/server/rbac";
import { getDefaultSemestersForYear } from "@/server/semesters";

const copyRegulationSchema = z.object({
  targetName: z.string().trim().min(2).max(64),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string; regId: string }> }
) {
  try {
    const { orgId, regId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_STRUCTURE", {
      organizationId: orgId,
    });

    const { targetName } = copyRegulationSchema.parse(await request.json());
    const normalizedName = targetName.trim();
    const prisma = getPrisma();

    const sourceReg = await prisma.regulation.findFirst({
      where: { id: regId, organizationId: orgId },
      include: {
        departments: {
          where: { archivedAt: null },
          include: {
            batches: {
              where: { archivedAt: null },
              include: {
                years: {
                  where: { archivedAt: null },
                  include: {
                    semesters: {
                      where: { archivedAt: null },
                    },
                    sections: {
                      where: { archivedAt: null },
                    },
                  },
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
        organizationId: orgId,
        name: { equals: normalizedName, mode: "insensitive" },
      },
    });
    if (conflict) {
      throw new AppError(409, `Regulation "${normalizedName}" already exists.`);
    }

    const cloned = await prisma.$transaction(async (tx) => {
      const newReg = await tx.regulation.create({
        data: { organizationId: orgId, name: normalizedName },
      });

      for (const dept of sourceReg.departments) {
        const newDept = await tx.department.create({
          data: {
            regulationId: newReg.id,
            name: dept.name,
            code: dept.code,
          },
        });

        for (const batch of dept.batches) {
          const newBatch = await tx.batch.create({
            data: {
              departmentId: newDept.id,
              name: batch.name,
              startYear: batch.startYear,
              endYear: batch.endYear,
            },
          });

          for (const yr of batch.years) {
            const newYear = await tx.year.create({
              data: {
                batchId: newBatch.id,
                yearNumber: yr.yearNumber,
                label: yr.label,
              },
            });

            const semestersToCreate =
              yr.semesters.length > 0
                ? yr.semesters.map((sem) => ({
                    yearId: newYear.id,
                    semesterNumber: sem.semesterNumber,
                    label: sem.label,
                  }))
                : getDefaultSemestersForYear(yr.yearNumber).map((sem) => ({
                    yearId: newYear.id,
                    semesterNumber: sem.semesterNumber,
                    label: sem.label,
                  }));

            await tx.semester.createMany({
              data: semestersToCreate,
              skipDuplicates: true,
            });

            if (yr.sections.length > 0) {
              await tx.section.createMany({
                data: yr.sections.map((sec) => ({
                  yearId: newYear.id,
                  name: sec.name,
                })),
              });
            }
          }
        }
      }

      return newReg;
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "REGULATION_COPIED",
      targetType: "Regulation",
      targetId: cloned.id,
      metadata: {
        sourceRegulationId: sourceReg.id,
        sourceName: sourceReg.name,
        targetName: normalizedName,
      },
    });

    return NextResponse.json({ regulation: cloned }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
