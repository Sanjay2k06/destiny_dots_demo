import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { callPrepBackend } from "@/lib/prep-proxy";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ detail: "Sign in to Destiny Dots first." }, { status: 401 });
  }

  const secret = process.env.DESTINY_SSO_SECRET || "destiny-dots-local-sso-bridge-2026";

  try {
    const res = await callPrepBackend("/api/auth/destiny-sso/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Destiny-SSO-Secret": secret,
      },
      body: JSON.stringify({
        email: session.user.email,
        name: session.user.name || "",
        role: session.user.role || "student",
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        { detail: data?.detail || "Could not authenticate with Interview Prep backend." },
        { status: res.status },
      );
    }

    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("prep-sso error:", err);
    return NextResponse.json(
      { detail: "Interview Prep backend is not reachable right now." },
      { status: 500 },
    );
  }
}
