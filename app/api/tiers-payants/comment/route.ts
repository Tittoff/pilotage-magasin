import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

type RuntimeEnv = {
  pilotage_magasin_db: D1Database;
};

type CommentBody = {
  rowKey?: unknown;
  comment?: unknown;
};

// Enregistre le commentaire de relance d'une ligne de tiers-payants
// (ex. "Relancee par telephone le 20/12/2026"). Les commentaires servent
// uniquement au suivi du magasin : ils ne sont jamais envoyes au logiciel.
export async function POST(request: NextRequest) {
  try {
    const { env } = getCloudflareContext();
    const runtime = env as unknown as RuntimeEnv;

    const body = (await request.json()) as CommentBody;

    const rowKey =
      typeof body.rowKey === "string" ? body.rowKey.trim() : "";
    const comment =
      typeof body.comment === "string" ? body.comment.trim() : "";

    if (!rowKey || rowKey.length > 500) {
      return NextResponse.json(
        { error: "Ligne de paiement invalide." },
        { status: 400 }
      );
    }

    if (comment.length > 1000) {
      return NextResponse.json(
        { error: "Commentaire trop long (max 1000 caracteres)." },
        { status: 400 }
      );
    }

    await runtime.pilotage_magasin_db
      .prepare(
        `
        INSERT INTO tiers_payant_commentaires (row_key, comment, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(row_key) DO UPDATE SET
          comment = excluded.comment,
          updated_at = CURRENT_TIMESTAMP
      `
      )
      .bind(rowKey, comment)
      .run();

    return NextResponse.json({ ok: true, comment });
  } catch (error) {
    console.error("Erreur enregistrement commentaire relance :", error);
    return NextResponse.json(
      { error: "Enregistrement impossible." },
      { status: 500 }
    );
  }
}
