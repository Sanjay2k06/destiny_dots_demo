import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ detail: "Sign in to Destiny Dots first." }, { status: 401 });
  }

  const backend = (process.env.PREP_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
  const secret = process.env.DESTINY_SSO_SECRET || "destiny-dots-local-sso-bridge-2026";

  try {
    const res = await fetch(`${backend}/api/auth/destiny-sso/`, {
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
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        { detail: data?.detail || "Could not authenticate with Interview Prep backend." },
        { status: res.status },
      );
    }

    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { detail: "Interview Prep backend is not reachable right now. Ensure the Django server is running on port 8000." },
      { status: 502 },
    );
  }
}
