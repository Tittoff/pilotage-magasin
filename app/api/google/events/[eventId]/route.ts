import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedCalendarClient, googleErrorMessage } from "@/lib/google-calendar";
import type { calendar_v3 } from "googleapis";

type UpdateEventBody = {
  calendarId?: string;
  destinationCalendarId?: string;
  event?: calendar_v3.Schema$Event;
};

type Context = { params: Promise<{ eventId: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const { eventId } = await context.params;
    const body = (await request.json()) as UpdateEventBody;

    if (!body.calendarId || !body.event) {
      return NextResponse.json({ error: "calendarId et event sont obligatoires." }, { status: 400 });
    }

    const sourceCalendarId = String(body.calendarId);
    const destinationCalendarId = String(body.destinationCalendarId || sourceCalendarId);
    const calendar = await getAuthorizedCalendarClient();

    // Modification classique dans le même agenda.
    if (sourceCalendarId === destinationCalendarId) {
      const result = await calendar.events.patch({
        calendarId: sourceCalendarId,
        eventId,
        requestBody: body.event,
      });
      return NextResponse.json({ event: result.data });
    }

    // Déplacement entre agendas : copie dans la destination, puis suppression de la source.
    const sourceResult = await calendar.events.get({
      calendarId: sourceCalendarId,
      eventId,
    });
    const movedEvent = { ...sourceResult.data };

    // Champs en lecture seule ou générés automatiquement par Google.
    for (const field of [
      "id", "etag", "htmlLink", "created", "updated", "creator", "organizer",
      "iCalUID", "sequence", "hangoutLink", "recurringEventId", "originalStartTime",
    ]) {
      Reflect.deleteProperty(movedEvent, field);
    }

    Object.assign(movedEvent, body.event);

    const inserted = await calendar.events.insert({
      calendarId: destinationCalendarId,
      requestBody: movedEvent,
      conferenceDataVersion: 1,
    });

    try {
      await calendar.events.delete({ calendarId: sourceCalendarId, eventId });
    } catch (deleteError) {
      // Si la suppression de l'original échoue, tenter d'annuler la copie.
      if (inserted.data.id) {
        try {
          await calendar.events.delete({
            calendarId: destinationCalendarId,
            eventId: inserted.data.id,
          });
        } catch {
          // Conserver l'erreur de suppression initiale.
        }
      }
      throw deleteError;
    }

    return NextResponse.json({ event: inserted.data, moved: true });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const { eventId } = await context.params;
    const calendarId = request.nextUrl.searchParams.get("calendarId");
    if (!calendarId) {
      return NextResponse.json({ error: "Le paramètre calendarId est obligatoire." }, { status: 400 });
    }
    const calendar = await getAuthorizedCalendarClient();
    await calendar.events.delete({ calendarId, eventId });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
