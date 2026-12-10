import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

type RuntimeEnv = {
  pilotage_magasin_db: D1Database;
  INGEST_TOKEN?: string;
};

type IngestBody = {
  date?: unknown;
  payload?: unknown;
  source?: unknown;
};

function isValidDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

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
    const body = await request.json() as IngestBody;

    if (!isValidDate(body.date)) {
      return NextResponse.json(
        { error: "Champ 'date' invalide. Format attendu : YYYY-MM-DD." },
        { status: 400 }
      );
    }

    if (
      !body.payload ||
      typeof body.payload !== "object" ||
      Array.isArray(body.payload)
    ) {
      return NextResponse.json(
        { error: "Champ 'payload' invalide. Objet JSON attendu." },
        { status: 400 }
      );
    }

    await runtime.pilotage_magasin_db
      .prepare(`
        INSERT INTO daily_metrics (date, source, payload, received_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(date) DO UPDATE SET
          source = excluded.source,
          payload = excluded.payload,
          received_at = CURRENT_TIMESTAMP
      `)
      .bind(
        body.date,
        typeof body.source === "string" && body.source
          ? body.source
          : "n8n",
        JSON.stringify(body.payload)
      )
      .run();

    return NextResponse.json({ success: true, date: body.date });
  } catch (error) {
    console.error("Erreur ingestion quotidienne :", error);
    return NextResponse.json({ error: "Ingestion impossible." }, { status: 500 });
  }
}
