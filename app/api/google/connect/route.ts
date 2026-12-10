
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getOAuthClient } from "@/lib/google-calendar";

export async function GET(request: NextRequest) {
  try {
    const auth = await getOAuthClient();
    const state = randomBytes(24).toString("hex");

    const url = auth.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: true,
      scope: [
        "https://www.googleapis.com/auth/calendar.events",
        "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
        "https://www.googleapis.com/auth/gmail.readonly",
      ],
      state,
    });

    const response = NextResponse.redirect(url);

    response.cookies.set("google_oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 600,
    });

    return response;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Configuration Google introuvable.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
