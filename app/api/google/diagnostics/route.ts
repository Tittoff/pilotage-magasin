import { NextResponse } from "next/server";
import { getGoogleTokenDiagnostics } from "@/lib/google-calendar";

export async function GET() {
  try {
    const diagnostics = await getGoogleTokenDiagnostics();
    return NextResponse.json({ diagnostics });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : "Diagnostic impossible",
      },
      { status: 500 }
    );
  }
}
