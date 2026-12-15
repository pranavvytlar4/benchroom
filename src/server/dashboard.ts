import { cache } from "react";
import { getPrisma } from "@/lib/prisma";

export async function fetchDashboardContext(userId: string) {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      username: true,
      photoUrl: true,
      bio: true,
      githubUrl: true,
      linkedinUrl: true,
      theme: true,
      passwordHash: true,
      onboardingCompleted: true,
      createdAt: true,
      memberships: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          scopeType: true,
          scopeId: true,
          rollNumber: true,
          employeeId: true,
          organization: {
            select: {
              id: true,
              name: true,
              slug: true,
              logoUrl: true,
              bannerUrl: true,
              settings: true,
            },
          },
          role: {
            select: {
              id: true,
              name: true,
              description: true,
              scopeType: true,
              permissions: {
                select: { permissionKey: true },
              },
            },
          },
          section: {
            select: {
              id: true,
              name: true,
              year: {
                select: {
                  id: true,
                  yearNumber: true,
                  label: true,
                  batch: {
                    select: {
                      id: true,
                      name: true,
                      department: {
                        select: {
                          id: true,
                          name: true,
                          code: true,
                          regulation: {
                            select: {
                              id: true,
                              name: true,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          memberSections: {
            select: {
              section: {
                select: {
                  id: true,
                },
              },
            },
          },
          memberDepartments: {
            select: {
              roleId: true,
              role: {
                select: {
                  id: true,
                  name: true,
                  sortOrder: true,
                  permissions: {
                    select: { permissionKey: true },
                  },
                },
              },
              department: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  regulation: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!user) {
    return null;
  }

  const { passwordHash, ...safeUser } = user;
  return {
    ...safeUser,
    hasPassword: Boolean(passwordHash),
  };
}

export const getDashboardContext = cache(fetchDashboardContext);
