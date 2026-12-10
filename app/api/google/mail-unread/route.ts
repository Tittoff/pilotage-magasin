import { NextResponse } from "next/server";
import { google } from "googleapis";
import { getAuthorizedAuthClient, googleErrorMessage } from "@/lib/google-calendar";

export const dynamic = "force-dynamic";

const UNREAD_QUERY =
  "is:unread in:inbox -category:promotions -category:social -category:forums";
const MAX_COUNTED = 10000;

export async function GET() {
  try {
    const auth = await getAuthorizedAuthClient();
    const gmail = google.gmail({ version: "v1", auth });

    const label = await gmail.users.labels.get({
      userId: "me",
      id: "INBOX",
    });

    let unread = 0;
    let pageToken: string | undefined;
    do {
      const page = await gmail.users.messages.list({
        userId: "me",
        q: UNREAD_QUERY,
        maxResults: 500,
        pageToken,
      });
      unread += page.data.messages?.length ?? 0;
      pageToken = page.data.nextPageToken ?? undefined;
    } while (pageToken && unread < MAX_COUNTED);

    return NextResponse.json({
      unread,
      total: label.data.messagesTotal ?? 0,
    });
  } catch (error) {
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
