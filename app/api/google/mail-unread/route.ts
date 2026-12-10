import { NextResponse } from "next/server";
import { google } from "googleapis";
import { getAuthorizedAuthClient, googleErrorMessage } from "@/lib/google-calendar";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await getAuthorizedAuthClient();
    const gmail = google.gmail({ version: "v1", auth });

    const label = await gmail.users.labels.get({
      userId: "me",
      id: "INBOX",
    });

    return NextResponse.json({
      unread: label.data.messagesUnread ?? 0,
      total: label.data.messagesTotal ?? 0,
    });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
