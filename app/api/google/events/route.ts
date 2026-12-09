import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedCalendarClient, googleErrorMessage } from "@/lib/google-calendar";
import type { calendar_v3 } from "googleapis";

type EventRequestBody = {
  calendarId?: string;
  event?: calendar_v3.Schema$Event;
};

export async function GET(request: NextRequest) {
  try {
    const calendarId = request.nextUrl.searchParams.get("calendarId") || "primary";
    const timeMin = request.nextUrl.searchParams.get("timeMin");
    const timeMax = request.nextUrl.searchParams.get("timeMax");
    if (!timeMin || !timeMax) {
      return NextResponse.json({ error: "Les paramètres timeMin et timeMax sont obligatoires." }, { status: 400 });
    }
    const calendar = await getAuthorizedCalendarClient();
    const result = await calendar.events.list({
      calendarId,
      timeMin,
      timeMax,
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 250,
    });
    return NextResponse.json({ events: result.data.items ?? [] });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as EventRequestBody;
    if (!body.calendarId || !body.event?.summary || !body.event?.start || !body.event?.end) {
      return NextResponse.json({ error: "Agenda, titre, début et fin sont obligatoires." }, { status: 400 });
    }
    const calendar = await getAuthorizedCalendarClient();
    const result = await calendar.events.insert({
      calendarId: body.calendarId,
      requestBody: body.event,
    });
    return NextResponse.json({ event: result.data });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
