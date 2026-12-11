import { NextResponse } from "next/server";
import { buildScheduleIcs, type CalendarEventItem } from "@/lib/ics";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";

interface RawScheduleEntry {
  id?: string;
  title?: string;
  day?: string;
  period?: string;
  startIso?: string;
  endIso?: string;
  subjectName?: string;
  room?: string;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const schedule = await prisma.schedule.findFirst({
      where: { id, archivedAt: null },
    });
    if (!schedule) throw new AppError(404, "Schedule not found.");

    const memberCtx = await requireOrgMember(user.id, schedule.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    if (
      !canAccessScopedResource(scope, {
        organizationId: schedule.organizationId,
        regulationId: schedule.regulationId,
        departmentId: schedule.departmentId,
        batchId: schedule.batchId,
        yearId: schedule.yearId,
        sectionId: schedule.sectionId,
      })
    ) {
      throw new AppError(403, "This schedule belongs to another section.");
    }

    const data = (schedule.data ?? {}) as { entries?: RawScheduleEntry[] };
    const entries = Array.isArray(data.entries) ? data.entries : [];

    const events: CalendarEventItem[] = entries.map((entry, idx) => ({
      uid: `${schedule.id}-${entry.id ?? idx}`,
      title: entry.subjectName
        ? `${entry.subjectName}: ${entry.title || schedule.title}`
        : entry.title || schedule.title,
      description: [schedule.description, entry.day, entry.period]
        .filter(Boolean)
        .join(" · "),
      location: entry.room,
      startIso: entry.startIso || schedule.createdAt.toISOString(),
      endIso: entry.endIso,
    }));

    const icsContent = buildScheduleIcs(schedule.title, events);
    return new NextResponse(icsContent, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="schedule-${schedule.id}.ics"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
