import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

const initialData = {
  tasks: [],
  notes: []
};

export async function GET() {
  try {
    const { env } = getCloudflareContext();

    let result = await env.pilotage_magasin_db
      .prepare("SELECT data FROM dashboard_state WHERE id = 1")
      .first<{ data: string }>();

    if (!result) {
      await env.pilotage_magasin_db
        .prepare("INSERT INTO dashboard_state (id, data) VALUES (1, ?)")
        .bind(JSON.stringify(initialData))
        .run();

      return NextResponse.json(initialData);
    }

    const storeData = JSON.parse(result.data);
    if (!Array.isArray(storeData.tasks) || !Array.isArray(storeData.notes)) {
      return NextResponse.json({ tasks: [], notes: [] });
    }
    return NextResponse.json(storeData);
  } catch (error) {
    console.error("Erreur lecture D1 :", error);
    return NextResponse.json(
      { error: "Lecture impossible" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as {
      tasks: unknown[];
      notes: unknown[];
    };

    if (!Array.isArray(body.tasks) || !Array.isArray(body.notes)) {
      return NextResponse.json(
        { error: "Données invalides" },
        { status: 400 }
      );
    }

    const { env } = getCloudflareContext();

    await env.pilotage_magasin_db
      .prepare(`
        INSERT INTO dashboard_state (id, data, updated_at)
        VALUES (1, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
          data = excluded.data,
          updated_at = CURRENT_TIMESTAMP
      `)
      .bind(JSON.stringify(body))
      .run();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur sauvegarde D1 :", error);
    return NextResponse.json(
      { error: "Sauvegarde impossible" },
      { status: 500 }
    );
  }
}

