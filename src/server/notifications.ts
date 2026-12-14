import type { NotificationType, Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

export async function createNotifications(params: {
  organizationId: string;
  userIds: string[];
  type: NotificationType;
  title: string;
  body: string;
  linkUrl?: string;
  payload?: Prisma.InputJsonValue;
}) {
  const uniqueIds = [...new Set(params.userIds.filter(Boolean))];
  if (uniqueIds.length === 0) return;

  const prisma = getPrisma();
  await prisma.notification.createMany({
    data: uniqueIds.map((userId) => ({
      organizationId: params.organizationId,
      userId,
      type: params.type,
      title: params.title,
      body: params.body,
      linkUrl: params.linkUrl ?? null,
      payload: params.payload ?? {},
    })),
  });
}

export async function notifyScopeMembers(params: {
  organizationId: string;
  excludeUserId?: string;
  sectionId?: string | null;
  batchId?: string | null;
  departmentId?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  linkUrl?: string;
}) {
  const prisma = getPrisma();
  const memberships = await prisma.membership.findMany({
    where: {
      organizationId: params.organizationId,
      status: "ACTIVE",
      ...(params.sectionId
        ? {
            OR: [
              { sectionId: params.sectionId },
              { memberSections: { some: { sectionId: params.sectionId } } },
            ],
          }
        : params.batchId
          ? {
              section: { year: { batchId: params.batchId } },
            }
          : params.departmentId
            ? {
                OR: [
                  { scopeType: "DEPARTMENT" as const, scopeId: params.departmentId },
                  {
                    memberDepartments: {
                      some: { departmentId: params.departmentId },
                    },
                  },
                  {
                    section: { year: { batch: { departmentId: params.departmentId } } },
                  },
                ],
              }
            : {}),
    },
    select: { userId: true },
  });

  const userIds = memberships
    .map((m) => m.userId)
    .filter((id) => id !== params.excludeUserId);

  await createNotifications({
    organizationId: params.organizationId,
    userIds,
    type: params.type,
    title: params.title,
    body: params.body,
    linkUrl: params.linkUrl,
  });
}
