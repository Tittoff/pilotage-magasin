import { NextResponse, type NextRequest } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

function getSecret(name: string): string {
  let runtimeValue: unknown;
  try {
    runtimeValue = (getCloudflareContext().env as unknown as Record<string, unknown>)[name];
  } catch {
    runtimeValue = undefined;
  }
  if (typeof runtimeValue === "string" && runtimeValue) return runtimeValue;
  return process.env[name] ?? "";
}

function decodeBasicCredentials(encoded: string): string {
  const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function isAuthorized(request: NextRequest): boolean {
  const username = getSecret("DASHBOARD_USERNAME");
  const password = getSecret("DASHBOARD_PASSWORD");
  if (!username || !password) return false;

  const header = request.headers.get("authorization") ?? "";
  const [scheme, encoded] = header.split(" ");
  if (scheme?.toLowerCase() !== "basic" || !encoded) return false;

  try {
    const decoded = decodeBasicCredentials(encoded);
    const separator = decoded.indexOf(":");
    if (separator < 0) return false;
    return (
      decoded.slice(0, separator) === username &&
      decoded.slice(separator + 1) === password
    );
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  if (isAuthorized(request)) return NextResponse.next();

  if (!getSecret("DASHBOARD_USERNAME") || !getSecret("DASHBOARD_PASSWORD")) {
    return new NextResponse(
      "Accès protégé : créez d'abord les secrets DASHBOARD_USERNAME et DASHBOARD_PASSWORD (voir README-INSTALLATION.txt).",
      { status: 500 }
    );
  }

  return new NextResponse("Identifiants requis.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Pilotage Magasin", charset="UTF-8"',
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/ingest).*)"],
};
