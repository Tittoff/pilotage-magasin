import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

type RuntimeEnv = {
  pilotage_magasin_db: D1Database;
};

export async function GET() {
  try {
    const { env } = getCloudflareContext();
    const runtime = env as unknown as RuntimeEnv;

    const result = await runtime.pilotage_magasin_db
      .prepare(
        "SELECT date, source, payload, received_at FROM daily_metrics ORDER BY date DESC LIMIT 90"
      )
      .all<{ date: string; source: string | null; payload: string; received_at: string }>();

    const days = result.results.map((row) => {
      let payload: unknown;
      try {
        payload = JSON.parse(row.payload);
      } catch {
        payload = null;
      }
      return {
        date: row.date,
        source: row.source,
        receivedAt: row.received_at,
        payload,
      };
    });

    return NextResponse.json({ days });
  } catch (error) {
    console.error("Erreur lecture des metriques :", error);
    return NextResponse.json({ error: "Lecture impossible." }, { status: 500 });
  }
}
