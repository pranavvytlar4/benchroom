import "dotenv/config";
import { getPrisma } from "../src/lib/prisma";
import { seedDefaultRolesForOrganization } from "../src/server/organizations";
import { ensureSemestersForYear } from "../src/server/semesters";

async function main() {
  const prisma = getPrisma();

  // Create a system demo admin user so the sample college org has a valid owner
  const adminUser = await prisma.user.upsert({
    where: { email: "admin@horizoncollege.edu" },
    update: {},
    create: {
      email: "admin@horizoncollege.edu",
      name: "Dr. Pranav Rao",
      username: "pranav_admin",
      onboardingCompleted: true,
      bio: "Campus Administrator at Horizon Institute of Technology",
    },
  });

  let org = await prisma.organization.findUnique({
    where: { slug: "horizon-institute" },
  });

  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: "Horizon Institute of Technology",
        slug: "horizon-institute",
        ownerId: adminUser.id,
        settings: {
          allowedEmailDomains: [],
          inviteOnly: false,
          allowPublicShareLinks: false,
          defaultMaxTeamSize: 4,
          maxUploadMb: 25,
        },
      },
    });
  }

  const roleMap = await prisma.$transaction(async (tx) => {
    const map = await seedDefaultRolesForOrganization(tx, org.id);

    await tx.membership.upsert({
      where: {
        userId_organizationId: {
          userId: adminUser.id,
          organizationId: org.id,
        },
      },
      update: {
        roleId: map["Owner / Admin"],
        scopeType: "ORG",
        scopeId: org.id,
      },
      create: {
        userId: adminUser.id,
        organizationId: org.id,
        roleId: map["Owner / Admin"],
        scopeType: "ORG",
        scopeId: org.id,
        status: "ACTIVE",
      },
    });

    const reg = await tx.regulation.upsert({
      where: {
        organizationId_name: {
          organizationId: org.id,
          name: "R25 Regulation",
        },
      },
      update: {},
      create: {
        organizationId: org.id,
        name: "R25 Regulation",
      },
    });

    const depts = [
      { code: "CSM", name: "Computer Science & Engineering (AI & ML)" },
      { code: "CSE", name: "Computer Science & Engineering" },
    ];

    for (const dept of depts) {
      const deptRow = await tx.department.upsert({
        where: {
          regulationId_code: {
            regulationId: reg.id,
            code: dept.code,
          },
        },
        update: {},
        create: {
          regulationId: reg.id,
          code: dept.code,
          name: dept.name,
        },
      });

      const batchRow = await tx.batch.upsert({
        where: {
          departmentId_name: {
            departmentId: deptRow.id,
            name: "2025 to 2029 batch",
          },
        },
        update: {},
        create: {
          departmentId: deptRow.id,
          name: "2025 to 2029 batch",
          startYear: 2025,
          endYear: 2029,
        },
      });

      const yearRow = await tx.year.upsert({
        where: {
          batchId_yearNumber: {
            batchId: batchRow.id,
            yearNumber: 1,
          },
        },
        update: {},
        create: {
          batchId: batchRow.id,
          yearNumber: 1,
          label: "1 year",
        },
      });

      await ensureSemestersForYear(tx, yearRow.id, 1);

      for (const secName of [`${dept.code}-A`, `${dept.code}-B`]) {
        await tx.section.upsert({
          where: {
            yearId_name: {
              yearId: yearRow.id,
              name: secName,
            },
          },
          update: {},
          create: {
            yearId: yearRow.id,
            name: secName,
          },
        });
      }
    }

    return map;
  });

  console.log(
    `Seeded organization "${org.name}" with ${Object.keys(roleMap).length} default roles.`
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
