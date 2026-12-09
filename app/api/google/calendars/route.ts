import { NextResponse } from "next/server";
import { getAuthorizedCalendarClient, googleErrorMessage } from "@/lib/google-calendar";

export async function GET() {
  try {
    const calendar = await getAuthorizedCalendarClient();
    const result = await calendar.calendarList.list({ maxResults: 250 });
    const calendars = (result.data.items ?? []).map((item) => ({
      id: item.id,
      summary: item.summary ?? "Agenda sans nom",
      backgroundColor: item.backgroundColor ?? "#4285F4",
      foregroundColor: item.foregroundColor ?? "#FFFFFF",
      primary: item.primary ?? false,
      accessRole: item.accessRole ?? "reader",
      selected: item.selected ?? true,
    }));
    return NextResponse.json({ calendars });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
