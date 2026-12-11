import { NextResponse } from "next/server";
import { getAuthorizedCalendarClient, googleErrorMessage } from "@/lib/google-calendar";

export const dynamic = "force-dynamic";

const weekCalendarPattern = /num[ée]ros?\s+de\s+semaine/i;
const weekEventPattern = /^(?:semaine|s)\s?\d{1,2}$/i;

export async function GET() {
  try {
    const calendar = await getAuthorizedCalendarClient();

    const list = await calendar.calendarList.list();
    const calendars = (list.data.items ?? []).filter((item) => item.id);
    const weekCalendarIds = new Set(
      calendars
        .filter((item) => weekCalendarPattern.test(item.summary ?? ""))
        .map((item) => item.id as string)
    );

    const timeMin = new Date().toISOString();

    const results = await Promise.allSettled(
      calendars.map((item) =>
        calendar.events.list({
          calendarId: item.id as string,
          timeMin,
          singleEvents: true,
          orderBy: "startTime",
          maxResults: 10,
        })
      )
    );

    const events = results
      .flatMap((result, index) => {
        if (result.status !== "fulfilled") return [];
        const calendar = calendars[index];
        if (!calendar || weekCalendarIds.has(calendar.id as string)) return [];
        const color = calendar.backgroundColor ?? "#4285F4";
        const foreground = calendar.foregroundColor ?? "#FFFFFF";
        return (result.value.data.items ?? []).map((event) => ({
          event,
          color,
          foreground,
        }));
      })
      .filter((entry) => entry.event.start?.dateTime || entry.event.start?.date)
      .filter((entry) => !weekEventPattern.test((entry.event.summary ?? "").trim()))
      .sort((a, b) => {
        const startA = a.event.start?.dateTime ?? `${a.event.start?.date}T00:00:00`;
        const startB = b.event.start?.dateTime ?? `${b.event.start?.date}T00:00:00`;
        return startA.localeCompare(startB);
      })
      .slice(0, 5)
      .map((entry) => ({
        id: entry.event.id,
        summary: entry.event.summary ?? "Sans titre",
        start: entry.event.start,
        end: entry.event.end,
        htmlLink: entry.event.htmlLink,
        color: entry.color,
        foreground: entry.foreground,
      }));

    return NextResponse.json({ events });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
