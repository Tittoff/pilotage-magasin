import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

type RuntimeEnv = {
  pilotage_magasin_db: D1Database;
  INGEST_TOKEN?: string;
};

type IngestBody = {
  payload?: unknown;
};

function isValidIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

type Row = {
  date: string;
  assure: string;
  facture: string;
  reste: number;
};

function isValidRows(value: unknown): value is Row[] {
  return (
    Array.isArray(value) &&
    value.every(
      (row) =>
        !!row &&
        typeof row === "object" &&
        !Array.isArray(row) &&
        isValidIsoDate((row as Row).date) &&
        typeof (row as Row).assure === "string"
    )
  );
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
    const payload = body.payload;

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return NextResponse.json(
        { error: "Champ 'payload' invalide. Objet JSON attendu." },
        { status: 400 }
      );
    }

    const rows = (payload as { rows?: unknown }).rows;

    if (!isValidRows(rows)) {
      return NextResponse.json(
        { error: "Champ 'payload.rows' invalide." },
        { status: 400 }
      );
    }

    await runtime.pilotage_magasin_db
      .prepare(`
        INSERT INTO tiers_payants (id, payload, received_at)
        VALUES ('current', ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
          payload = excluded.payload,
          received_at = CURRENT_TIMESTAMP
      `)
      .bind(JSON.stringify(payload))
      .run();

    return NextResponse.json({ success: true, count: rows.length });
  } catch (error) {
    console.error("Erreur ingestion tiers-payants :", error);
    return NextResponse.json({ error: "Ingestion impossible." }, { status: 500 });
  }
}
