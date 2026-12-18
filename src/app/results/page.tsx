import { Suspense } from "react";
import { ExamResultsHub } from "@/components/exam-results-hub";
import { PageSkeleton } from "@/components/page-skeleton";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canViewUploadedExamResultDocuments,
  type ExamResultTypeValue,
} from "@/lib/exam-results";
import { getPrisma } from "@/lib/prisma";
import {
  buildHierarchicalResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import {
  EXAM_RESULT_BATCH_INCLUDE,
  getOrgSubjectCatalogForResults,
  serializeExamResultBatchForStaff,
} from "@/server/exam-results";
import { getScopedStructureTree } from "@/server/org-queries";
import { requireOrgMember } from "@/server/rbac";

async function ExamResultsView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const orgId = activeMembership.organization.id;
        const memberCtx = await requireOrgMember(user.id, orgId);
        const canViewDocuments = canViewUploadedExamResultDocuments(
          memberCtx.roleName,
          memberCtx.authority
        );
        const canUpload =
          canViewDocuments &&
          (permissions.includes("UPLOAD_CONTENT") ||
            permissions.includes("MANAGE_SCHEDULES") ||
            permissions.includes("MANAGE_STRUCTURE") ||
            permissions.includes("MANAGE_ROLES"));

        const lookupTree = await getScopedStructureTree(orgId, {
          organizationId: orgId,
          scopeType: "ORG",
        });
        const scope = scopeProfileFromMemberCtx(memberCtx);
        const uploadTree = canUpload
          ? await getScopedStructureTree(orgId, scope)
          : [];

        const prisma = getPrisma();
        // Privacy barrier: students & CRs never receive uploaded document batches.
        const initialBatches = canViewDocuments
          ? (
              await prisma.examResultBatch.findMany({
                where: {
                  AND: [
                    buildHierarchicalResourceWhere(scope),
                    { archivedAt: null },
                  ],
                },
                orderBy: [{ createdAt: "desc" }],
                include: EXAM_RESULT_BATCH_INCLUDE,
                take: 100,
              })
            ).map((batch) => {
              const serialized = serializeExamResultBatchForStaff(batch, orgId);
              return {
                ...serialized,
                examType: serialized.examType as ExamResultTypeValue,
                createdAt: serialized.createdAt.toISOString(),
                updatedAt: serialized.updatedAt.toISOString(),
              };
            })
          : [];

        const subjectCatalog = canUpload
          ? await getOrgSubjectCatalogForResults({ organizationId: orgId })
          : [];

        return (
          <ExamResultsHub
            organizationId={orgId}
            maxUploadMb={organizationSettings.maxUploadMb}
            defaultRollNumber={activeMembership.rollNumber}
            lookupTree={lookupTree}
            uploadTree={uploadTree}
            subjectCatalog={subjectCatalog}
            canUpload={canUpload}
            canViewDocuments={canViewDocuments}
            canTargetOrgScope={memberCtx.authority.scopeType === "ORG"}
            initialBatches={initialBatches}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function ResultsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ExamResultsView />
    </Suspense>
  );
}
