import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

type RuntimeEnv = {
  pilotage_magasin_db: D1Database;
};

type Row = {
  date: string;
  assure: string;
  facture: string;
  reste: number;
};

// Delai (en jours) au-dela duquel un paiement en attente doit etre relance
const SEUIL_RELANCE_JOURS = 10;

// Cle stable d'une ligne de paiement (facture + date + assure), utilisee
// pour rattacher les commentaires de relance meme apres un nouvel import.
function rowKey(row: { facture: string; date: string; assure: string }) {
  return `${row.facture}|${row.date}|${row.assure}`;
}

export async function GET() {
  try {
    const { env } = getCloudflareContext();
    const runtime = env as unknown as RuntimeEnv;

    const result = await runtime.pilotage_magasin_db
      .prepare(
        "SELECT payload, received_at FROM tiers_payants WHERE id = 'current' LIMIT 1"
      )
      .first<{ payload: string; received_at: string }>();

    if (!result) {
      return NextResponse.json({
        printDate: null,
        receivedAt: null,
        items: [],
        summary: { totalEnAttente: 0, nbARelancer: 0, montantARelancer: 0 },
      });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(result.payload);
    } catch {
      payload = null;
    }

    const rows = (
      payload && typeof payload === "object"
        ? (payload as { rows?: unknown }).rows
        : null
    ) as Row[] | null;

    const printDate =
      payload && typeof payload === "object"
        ? (payload as { printDate?: unknown }).printDate
        : null;

    // Commentaires de relance enregistres par le magasin ("relancee le ...").
    let comments: Record<string, { comment: string; updatedAt: string }> = {};
    try {
      const commentsResult = await runtime.pilotage_magasin_db
        .prepare(
          "SELECT row_key, comment, updated_at FROM tiers_payant_commentaires"
        )
        .all<{ row_key: string; comment: string; updated_at: string }>();

      for (const row of commentsResult.results ?? []) {
        comments[row.row_key] = {
          comment: row.comment,
          updatedAt: row.updated_at,
        };
      }
    } catch (commentError) {
      console.error("Erreur lecture commentaires relance :", commentError);
    }

    const items = (Array.isArray(rows) ? rows : [])
      .filter(
        (row): row is Row =>
          !!row &&
          typeof row === "object" &&
          typeof row.date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(row.date)
      )
      .map((row) => {
        const paymentTime = Date.parse(`${row.date}T12:00:00Z`);
        const daysWaiting = Number.isFinite(paymentTime)
          ? Math.max(
              0,
              Math.floor((Date.now() - paymentTime) / 86400000)
            )
          : 0;
        return {
          date: row.date,
          assure: String(row.assure ?? ""),
          facture: String(row.facture ?? ""),
          reste: Number(row.reste) || 0,
          daysWaiting,
          aRelancer: daysWaiting > SEUIL_RELANCE_JOURS,
        };
      })
      .map((item) => {
        const key = rowKey(item);
        const commentInfo = comments[key];

        return {
          ...item,
          rowKey: key,
          comment: commentInfo?.comment ?? "",
          commentUpdatedAt: commentInfo?.updatedAt ?? null,
        };
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    const aRelancer = items.filter((item) => item.aRelancer);

    return NextResponse.json({
      printDate: typeof printDate === "string" ? printDate : null,
      receivedAt: result.received_at,
      items,
      summary: {
        totalEnAttente:
          Math.round(items.reduce((total, item) => total + item.reste, 0) * 100) /
          100,
        nbARelancer: aRelancer.length,
        montantARelancer:
          Math.round(
            aRelancer.reduce((total, item) => total + item.reste, 0) * 100
          ) / 100,
      },
    });
  } catch (error) {
    console.error("Erreur lecture des tiers-payants :", error);
    return NextResponse.json({ error: "Lecture impossible." }, { status: 500 });
  }
}
