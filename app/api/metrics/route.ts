import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

function parseAmount(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value !== "string") return 0;
  const cleaned = value.replace(/\s/g, "").replace(/[^\d.,-]/g, "");
  if (!cleaned) return 0;
  const normalized = cleaned.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sumTtc(payload: unknown): number {
  if (!payload || typeof payload !== "object") return 0;
  const rows = (payload as { rows?: unknown }).rows;
  if (!Array.isArray(rows)) return 0;

  let total = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const ttc = Object.entries(row as Record<string, unknown>).find(([key]) =>
      /ttc/i.test(key)
    );
    if (ttc) total += parseAmount(ttc[1]);
  }
  return total;
}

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

    const isoDate = (d: Date) => d.toISOString().slice(0, 10);
    const yesterday = isoDate(new Date(Date.now() - 86400000));
    const monthPrefix = isoDate(new Date()).slice(0, 7);

    const yesterdayEntry = days.find((day) => day.date === yesterday);
    const latestEntry = days[0];

    const caEntry = yesterdayEntry ?? latestEntry;
    const yesterdayCA = caEntry ? sumTtc(caEntry.payload) : null;

    const monthCumulative = days
      .filter((day) => day.date.startsWith(monthPrefix))
      .reduce((total, day) => total + sumTtc(day.payload), 0);

    return NextResponse.json({
      days,
      summary: {
        yesterdayCA,
        caDate: caEntry?.date ?? null,
        monthCumulative,
        lastDataDate: latestEntry?.date ?? null,
      },
    });
  } catch (error) {
    console.error("Erreur lecture des metriques :", error);
    return NextResponse.json({ error: "Lecture impossible." }, { status: 500 });
  }
}
