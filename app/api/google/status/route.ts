import { NextResponse } from "next/server";
import {
  isGoogleConnected,
  getGoogleTokenDiagnostics,
} from "@/lib/google-calendar";

export async function GET() {
  const connected = await isGoogleConnected();

  try {
    const diagnostics = await getGoogleTokenDiagnostics();
    return NextResponse.json({ connected, diagnostics });
  } catch (error) {
    return NextResponse.json({
      connected,
      diagnosticsError:
        error instanceof Error ? error.message : "Diagnostic impossible",
    });
  }
}
