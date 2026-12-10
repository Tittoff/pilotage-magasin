
import { google } from "googleapis";
import { getCloudflareContext } from "@opennextjs/cloudflare";

type RuntimeEnv = {
  pilotage_magasin_db: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_TOKEN_ENCRYPTION_KEY?: string;
  GOOGLE_REDIRECT_URI?: string;
};

type GoogleTokens = Record<string, unknown>;

function getRuntimeConfig() {
  const { env } = getCloudflareContext();
  const runtime = env as unknown as RuntimeEnv;

  const clientId =
    runtime.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const clientSecret =
    runtime.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;

  const redirectUri =
    runtime.GOOGLE_REDIRECT_URI ||
    process.env.GOOGLE_REDIRECT_URI ||
    (process.env.NODE_ENV === "production"
      ? "https://dashboard.acdcoptique.workers.dev/api/google/callback"
      : "http://localhost:3000/api/google/callback");

  if (!clientId || !clientSecret) {
    throw new Error("Identifiants Google OAuth manquants dans les variables d'environnement.");
  }

  return {
    runtime,
    clientId,
    clientSecret,
    redirectUri,
  };
}

async function decompressingFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const response = await fetch(input, init);

  if (!response.body) {
    return response;
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!(bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b)) {
    return new Response(buffer, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }

  const stream = new Blob([buffer])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const decompressed = await new Response(stream).arrayBuffer();

  const headers = new Headers(response.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");

  return new Response(decompressed, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function getAuthorizedAuthClient() {
  const auth = await getOAuthClient();
  const tokens = await readTokens();

  auth.setCredentials(tokens);

  return auth;
}

export async function getOAuthClient() {
  const { clientId, clientSecret, redirectUri } = getRuntimeConfig();

  return new google.auth.OAuth2({
    clientId,
    clientSecret,
    redirectUri,
    transporterOptions: {
      fetchImplementation: decompressingFetch,
    },
  });
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}


async function getEncryptionKey(): Promise<CryptoKey> {
  const { runtime } = getRuntimeConfig();
  const keyValue =
    runtime.GOOGLE_TOKEN_ENCRYPTION_KEY ||
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;

  if (!keyValue) {
    throw new Error("ClÃ© de chiffrement Google manquante.");
  }

  const rawKey = decodeBase64(keyValue);

  if (rawKey.length !== 32) {
    throw new Error("La clÃ© de chiffrement doit contenir 32 octets.");
  }

  // Copier la clÃ© dans un ArrayBuffer compatible avec Web Crypto.
  const keyBuffer = new ArrayBuffer(32);
  new Uint8Array(keyBuffer).set(rawKey);

  return crypto.subtle.importKey(
    "raw",
    keyBuffer,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}


async function encryptTokens(tokens: GoogleTokens): Promise<string> {
  const key = await getEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(tokens));

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    data
  );

  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.length);

  return encodeBase64(combined);
}

function corruptedTokensError(): Error {
  return new Error(
    "Les jetons Google enregistrés sont corrompus par une ancienne version du code. Relancez la connexion Google pour les remplacer."
  );
}

async function decryptTokens(value: string): Promise<GoogleTokens> {
  const key = await getEncryptionKey();
  const combined = decodeBase64(value);

  if (combined.length <= 12) {
    throw new Error("DonnÃ©es Google chiffrÃ©es invalides.");
  }

  const iv = combined.slice(0, 12);
  const encrypted = combined.slice(12);

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    encrypted
  );

  let decodedBytes = new Uint8Array(decrypted);

  // DÃ©compression des Ã©ventuelles couches GZIP.
  let compressionLayers = 0;

  while (
    decodedBytes.length >= 2 &&
    decodedBytes[0] === 0x1f &&
    decodedBytes[1] === 0x8b &&
    compressionLayers < 5
  ) {
    const buffer = decodedBytes.buffer.slice(
      decodedBytes.byteOffset,
      decodedBytes.byteOffset + decodedBytes.byteLength
    );

    const stream = new Blob([buffer])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));

    decodedBytes = new Uint8Array(
      await new Response(stream).arrayBuffer()
    );

    compressionLayers++;
  }

  if (
    decodedBytes.length >= 2 &&
    decodedBytes[0] === 0x1f &&
    decodedBytes[1] === 0x8b
  ) {
    throw new Error("Trop de couches de compression GZIP.");
  }

  const decoded = new TextDecoder().decode(decodedBytes);
  let parsed: unknown;

  if (decoded.charCodeAt(0) === 0x1f) {
    throw corruptedTokensError();
  }

try {
  parsed = JSON.parse(decoded);
} catch (error) {
  const signature = Array.from(decodedBytes.slice(0, 8))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join(" ");

  throw new Error(
    `Diagnostic JSON initial : ${error instanceof Error ? error.message : "erreur inconnue"} | octets : ${signature} | taille : ${decodedBytes.length} | couches GZIP : ${compressionLayers}`
  );
}

  // Diagnostic des couches JSON successives.
  for (let i = 0; i < 3 && typeof parsed === "string"; i++) {
    const currentString = parsed;

    if (currentString.charCodeAt(0) === 0x1f) {
      throw corruptedTokensError();
    }

    try {
      parsed = JSON.parse(currentString);
    } catch (error) {
      const firstBytes = Array.from(
        new TextEncoder().encode(currentString).slice(0, 8)
      ).map((byte) => byte.toString(16).padStart(2, "0")).join(" ");

      throw new Error(
        `Diagnostic JSON couche ${i + 2} : ${error instanceof Error ? error.message : "erreur inconnue"} | octets : ${firstBytes} | longueur : ${currentString.length}`
      );
    }
  }

  // RÃ©cupÃ©ration d'un ancien objet transformÃ© en propriÃ©tÃ©s numÃ©riques.
  if (
    parsed !== null &&
    typeof parsed === "object" &&
    !Array.isArray(parsed)
  ) {
    const entries = Object.entries(parsed);

    const numericKeys = entries.every(
      ([key, value]) =>
        /^\d+$/.test(key) &&
        typeof value === "string" &&
        value.length === 1
    );

    if (numericKeys && entries.length > 0) {
      const sortedEntries = entries.sort(
        (a, b) => Number(a[0]) - Number(b[0])
      );

      const contiguous = sortedEntries.every(
        ([key], index) => Number(key) === index
      );

      if (contiguous) {
        const reconstructed = sortedEntries
          .map(([, value]) => value)
          .join("");

        if (reconstructed.charCodeAt(0) === 0x1f) {
          throw corruptedTokensError();
        }

        try {
          parsed = JSON.parse(reconstructed);
        } catch (error) {
          throw new Error(
            `Diagnostic reconstruction : ${error instanceof Error ? error.message : "erreur inconnue"} | longueur : ${reconstructed.length} | début : ${Array.from(new TextEncoder().encode(reconstructed).slice(0, 8)).map((byte) => byte.toString(16).padStart(2, "0")).join(" ")}`
          );
        }

        for (let i = 0; i < 3 && typeof parsed === "string"; i++) {
          const currentString = parsed;

          try {
            parsed = JSON.parse(currentString);
          } catch (error) {
            throw new Error(
              `Diagnostic reconstruction couche ${i + 1} : ${error instanceof Error ? error.message : "erreur inconnue"} | longueur : ${currentString.length} | début : ${Array.from(new TextEncoder().encode(currentString).slice(0, 8)).map((byte) => byte.toString(16).padStart(2, "0")).join(" ")}`
            );
          }
        }
      }
    }
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new Error("Format des jetons Google invalide.");
  }

  return parsed as GoogleTokens;
}

  

async function readTokens(): Promise<GoogleTokens> {
  const { runtime } = getRuntimeConfig();

  const result = await runtime.pilotage_magasin_db
    .prepare(
      "SELECT encrypted_tokens FROM google_oauth_tokens WHERE id = 1"
    )
    .first<{ encrypted_tokens: string }>();

  if (!result) {
    throw new Error(
      "Google n'est pas encore connectÃ©. Lance la connexion depuis le dashboard."
    );
  }

  return decryptTokens(result.encrypted_tokens);
}

export async function isGoogleConnected(): Promise<boolean> {
  try {
    await readTokens();
    return true;
  } catch {
    return false;
  }
}

export async function getGoogleTokenDiagnostics() {
  const tokens = await readTokens();

  return {
    accessTokenPresent:
      typeof tokens.access_token === "string" &&
      tokens.access_token.length > 0,
    refreshTokenPresent:
      typeof tokens.refresh_token === "string" &&
      tokens.refresh_token.length > 0,
    expiryPresent: Boolean(tokens.expiry_date),
    tokenKeys: Object.keys(tokens),
  };
}

export async function saveTokens(tokens: GoogleTokens) {
  const { runtime } = getRuntimeConfig();

  if (
    typeof tokens.access_token !== "string" ||
    !tokens.access_token ||
    typeof tokens.refresh_token !== "string" ||
    !tokens.refresh_token
  ) {
    throw new Error(
      "Google n'a pas fourni les deux jetons nécessaires. Aucune donnée existante n'a été remplacée."
    );
  }

  const encrypted = await encryptTokens(tokens);

  await runtime.pilotage_magasin_db
    .prepare(`
      INSERT INTO google_oauth_tokens (id, encrypted_tokens, updated_at)
      VALUES (1, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        encrypted_tokens = excluded.encrypted_tokens,
        updated_at = CURRENT_TIMESTAMP
    `)
    .bind(encrypted)
    .run();
}

export async function getAuthorizedCalendarClient() {
  const auth = await getOAuthClient();
  const tokens = await readTokens();

  const diagnostics = {
    accessTokenPresent: Boolean(tokens.access_token),
    refreshTokenPresent: Boolean(tokens.refresh_token),
    expiryPresent: Boolean(tokens.expiry_date),
    tokenKeys: Object.keys(tokens),
  };

  console.log("Diagnostic des jetons Google :", diagnostics);

  if (!tokens.access_token && !tokens.refresh_token) {
    throw new Error(
      "Les jetons Google sont enregistrÃ©s, mais aucun jeton d'accÃ¨s ou de renouvellement n'est prÃ©sent."
    );
  }

  auth.setCredentials(tokens);

  auth.on("tokens", (newTokens) => {
    void saveTokens(newTokens as GoogleTokens).catch((error) => {
      console.error("Erreur sauvegarde des jetons Google :", error);
    });
  });

  return google.calendar({
    version: "v3",
    auth,
  });
}

export function googleErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Erreur lors de la communication avec Google.";
}




