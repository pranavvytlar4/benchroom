import { getPrisma } from "@/lib/prisma";
import { resolveDownloadUrl } from "@/server/storage";

export async function findShareLinkWithSummary(token: string) {
  const prisma = getPrisma();
  return prisma.shareLink.findUnique({
    where: { token },
    include: {
      organization: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true, username: true } },
      contentItem: {
        include: {
          uploader: { select: { name: true, username: true } },
          subject: { select: { name: true, code: true } },
        },
      },
      schedule: {
        include: {
          createdBy: { select: { name: true, username: true } },
          subject: { select: { name: true, code: true } },
        },
      },
      project: {
        include: {
          createdBy: { select: { name: true, username: true } },
          mentor: { select: { name: true, username: true } },
          members: {
            where: { status: "ACCEPTED" },
            include: {
              user: { select: { name: true, username: true } },
            },
          },
        },
      },
    },
  });
}

export type ResolvedShareLink = NonNullable<
  Awaited<ReturnType<typeof findShareLinkWithSummary>>
>;

export function getShareOpenGraphPreview(link: ResolvedShareLink) {
  const ownerName =
    link.createdBy.name || `@${link.createdBy.username ?? "member"}`;
  if (link.contentItem) {
    return {
      title: `${link.contentItem.title} — Benchroom`,
      description: `${link.targetType} shared by ${ownerName} (${link.organization.name})`,
    };
  }
  if (link.schedule) {
    return {
      title: `${link.schedule.title} — Benchroom`,
      description: `${link.schedule.type} schedule shared by ${ownerName}`,
    };
  }
  if (link.project) {
    return {
      title: `${link.project.title} — Benchroom`,
      description: `Project (${link.project.domain}) shared by ${ownerName}`,
    };
  }
  return {
    title: "Shared Item — Benchroom",
    description: "Academic material shared via Benchroom",
  };
}

/**
 * Serializes ONLY the single target item so non-members cannot browse the parent organization.
 */
export function serializeSharedItemPayload(link: ResolvedShareLink) {
  const allowDownload = link.accessLevel === "VIEW_AND_DOWNLOAD";

  if (link.contentItem) {
    return {
      targetType: link.targetType,
      accessLevel: link.accessLevel,
      viewCount: link.viewCount,
      ownerName: link.createdBy.name,
      item: {
        id: link.contentItem.id,
        type: link.contentItem.type,
        title: link.contentItem.title,
        description: link.contentItem.description,
        fileName: link.contentItem.fileName,
        mimeType: link.contentItem.mimeType,
        fileSizeBytes: link.contentItem.fileSizeBytes,
        unitTag: link.contentItem.unitTag,
        category: link.contentItem.category,
        tags: link.contentItem.tags,
        subject: link.contentItem.subject,
        uploader: link.contentItem.uploader,
        previewUrl: resolveDownloadUrl(link.contentItem.fileUrl),
        downloadUrl: allowDownload
          ? resolveDownloadUrl(link.contentItem.fileUrl)
          : null,
        createdAt: link.contentItem.createdAt,
      },
    };
  }

  if (link.schedule) {
    return {
      targetType: link.targetType,
      accessLevel: link.accessLevel,
      viewCount: link.viewCount,
      ownerName: link.createdBy.name,
      schedule: {
        id: link.schedule.id,
        type: link.schedule.type,
        title: link.schedule.title,
        description: link.schedule.description,
        data: link.schedule.data,
        subject: link.schedule.subject,
        createdBy: link.schedule.createdBy,
      },
    };
  }

  if (link.project) {
    return {
      targetType: link.targetType,
      accessLevel: link.accessLevel,
      viewCount: link.viewCount,
      ownerName: link.createdBy.name,
      project: {
        id: link.project.id,
        title: link.project.title,
        description: link.project.description,
        techStack: link.project.techStack,
        domain: link.project.domain,
        githubUrl: link.project.githubUrl,
        demoUrl: link.project.demoUrl,
        reportUrl:
          allowDownload && link.project.reportUrl
            ? resolveDownloadUrl(link.project.reportUrl, 300, true)
            : null,
        pptUrl:
          allowDownload && link.project.pptUrl
            ? resolveDownloadUrl(link.project.pptUrl, 300, true)
            : null,
        status: link.project.status,
        reviewStatus: link.project.reviewStatus,
        mentor: link.project.mentor,
        members: link.project.members.map((m) => ({
          role: m.role,
          name: m.user.name,
          username: m.user.username,
        })),
      },
    };
  }

  return null;
}
