export interface CalendarEventItem {
  uid: string;
  title: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso?: string;
}

function toIcsUtcStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return "20260101T090000Z";
  }
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Builds an RFC 5545 iCalendar (.ics) file for schedules and milestones.
 */
export function buildScheduleIcs(
  calendarName: string,
  events: CalendarEventItem[]
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Benchroom//Academic Schedule//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  const stamp = toIcsUtcStamp(new Date().toISOString());

  for (const ev of events) {
    const start = toIcsUtcStamp(ev.startIso);
    const endDate = ev.endIso
      ? new Date(ev.endIso)
      : new Date(new Date(ev.startIso).getTime() + 60 * 60 * 1000);
    const end = toIcsUtcStamp(endDate.toISOString());

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeIcsText(ev.uid)}@benchroom.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART:${start}`);
    lines.push(`DTEND:${end}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    if (ev.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    }
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

/**
 * Generates a direct "Add to Google Calendar" URL for a single event.
 */
export function buildGoogleCalendarUrl(event: CalendarEventItem): string {
  const start = toIcsUtcStamp(event.startIso);
  const endDate = event.endIso
    ? new Date(event.endIso)
    : new Date(new Date(event.startIso).getTime() + 60 * 60 * 1000);
  const end = toIcsUtcStamp(endDate.toISOString());

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${start}/${end}`,
  });
  if (event.description) params.set("details", event.description);
  if (event.location) params.set("location", event.location);

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
