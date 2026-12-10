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
        const calendarId = calendars[index]?.id as string;
        if (weekCalendarIds.has(calendarId)) return [];
        return result.value.data.items ?? [];
      })
      .filter((event) => event.start?.dateTime || event.start?.date)
      .filter((event) => !weekEventPattern.test((event.summary ?? "").trim()))
      .sort((a, b) => {
        const startA = a.start?.dateTime ?? `${a.start?.date}T00:00:00`;
        const startB = b.start?.dateTime ?? `${b.start?.date}T00:00:00`;
        return startA.localeCompare(startB);
      })
      .slice(0, 5)
      .map((event) => ({
        id: event.id,
        summary: event.summary ?? "Sans titre",
        start: event.start,
        end: event.end,
        htmlLink: event.htmlLink,
      }));

    return NextResponse.json({ events });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
