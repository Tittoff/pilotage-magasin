import { NextResponse } from "next/server";
import { google } from "googleapis";
import {
  getAuthorizedAuthClient,
  googleErrorMessage,
} from "@/lib/google-calendar";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

type RuntimeEnv = {
  INGEST_TOKEN?: string;
};

type MarkReadBody = {
  query?: unknown;
};

// Marque comme lus (supprime le label UNREAD) les messages du compte Google
// connecte au dashboard correspondant a la recherche Gmail fournie.
// Appelle par n8n apres avoir traite un mail automatiquement.
export async function POST(request: Request) {
  const { env } = getCloudflareContext();
  const runtime = env as unknown as RuntimeEnv;

  const token = runtime.INGEST_TOKEN || process.env.INGEST_TOKEN;

  if (!token) {
    return NextResponse.json(
      { error: "Jeton d'ingestion non configure sur le serveur." },
      { status: 500 }
    );
  }

  if (request.headers.get("x-ingest-token") !== token) {
    return NextResponse.json({ error: "Non autorise." }, { status: 401 });
  }

  try {
    const body = await request.json() as MarkReadBody;
    const query = typeof body.query === "string" ? body.query.trim() : "";

    if (!query) {
      return NextResponse.json({ marked: 0 });
    }

    const auth = await getAuthorizedAuthClient();
    const gmail = google.gmail({ version: "v1", auth });

    const list = await gmail.users.messages.list({
      userId: "me",
      q: query,
      maxResults: 10,
    });

    const ids = (list.data.messages ?? [])
      .map((message) => message.id)
      .filter((id): id is string => !!id);

    for (const id of ids) {
      await gmail.users.messages.modify({
        userId: "me",
        id,
        requestBody: { removeLabelIds: ["UNREAD"] },
      });
    }

    return NextResponse.json({ marked: ids.length });
  } catch (error) {
    console.error("Erreur marquage lu :", error);
    return NextResponse.json({ error: googleErrorMessage(error) }, { status: 500 });
  }
}
