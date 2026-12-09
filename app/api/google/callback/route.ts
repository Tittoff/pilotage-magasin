import { NextRequest, NextResponse } from "next/server";
import { getOAuthClient, saveTokens } from "@/lib/google-calendar";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get("google_oauth_state")?.value;

  if (
    !code ||
    !returnedState ||
    !expectedState ||
    returnedState !== expectedState
  ) {
    return NextResponse.json(
      { error: "Réponse Google invalide ou expirée. Relance la connexion." },
      { status: 400 }
    );
  }

  try {
    const auth = await getOAuthClient();
    const tokenResult = await auth.getToken(code);

    // Récupération de la réponse HTTP brute de Google.
    const rawResponse: unknown =
      tokenResult.res?.data ?? tokenResult.tokens;

    // Conversion du texte JSON en véritable objet JavaScript.
    const parsedTokens: unknown =
      typeof rawResponse === "string"
        ? JSON.parse(rawResponse)
        : rawResponse;

    if (
      !parsedTokens ||
      typeof parsedTokens !== "object" ||
      Array.isArray(parsedTokens)
    ) {
      throw new Error("La réponse de Google n'est pas un objet JSON valide.");
    }

    const tokens = parsedTokens as Record<string, unknown>;

    const diagnostics = {
      accessTokenPresent: Boolean(tokens.access_token),
      refreshTokenPresent: Boolean(tokens.refresh_token),
      expiryPresent: Boolean(tokens.expiry_date),
      httpStatus: tokenResult.res?.status,
      tokenKeys: Object.keys(tokens),
    };

    console.log("Diagnostic OAuth Google :", diagnostics);

    if (
      typeof tokens.access_token !== "string" ||
      !tokens.access_token ||
      typeof tokens.refresh_token !== "string" ||
      !tokens.refresh_token
    ) {
      return NextResponse.json(
        {
          error: "Google n'a pas fourni les deux jetons nécessaires.",
          diagnostics,
        },
        { status: 500 }
      );
    }

    await saveTokens(tokens);

    const response = NextResponse.redirect(
      new URL("/?google=connected", request.url)
    );

    response.cookies.delete("google_oauth_state");

    return response;
  } catch (error) {
    console.error("Erreur callback Google :", error);

    const message =
      error instanceof Error
        ? error.message
        : "Échec de la connexion Google.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
