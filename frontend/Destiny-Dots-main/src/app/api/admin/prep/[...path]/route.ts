import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { callPrepBackend } from "@/lib/prep-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SSO_SECRET = process.env.DESTINY_SSO_SECRET || "destiny-dots-local-sso-bridge-2026";

async function getAdminAccessToken(email: string, name: string): Promise<string | null> {
  const ssoRes = await callPrepBackend("/api/auth/destiny-sso/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Destiny-SSO-Secret": SSO_SECRET,
    },
    body: JSON.stringify({ email, name, role: "admin" }),
  });
  if (!ssoRes.ok) return null;
  const payload = await ssoRes.json().catch(() => null);
  return payload?.access || payload?.tokens?.access || null;
}

async function handleAdminProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ detail: "Unauthorized." }, { status: 401 });
  }
  if ((session.user.role || "").toLowerCase() !== "admin") {
    return NextResponse.json({ detail: "Admin access required." }, { status: 403 });
  }

  const { path } = await context.params;
  const cleanSegments = (path || []).filter(Boolean).map((s) => encodeURIComponent(s));
  const targetPath = `/api/platform/admin/${cleanSegments.join("/")}${cleanSegments.length ? "/" : ""}${req.nextUrl.search}`;

  try {
    const accessToken = await getAdminAccessToken(session.user.email, session.user.name || "");
    if (!accessToken) {
      return NextResponse.json(
        { detail: "Could not authorize admin access with Interview Prep backend." },
        { status: 502 },
      );
    }

    const forwardHeaders = new Headers();
    forwardHeaders.set("Authorization", `Bearer ${accessToken}`);
    const contentType = req.headers.get("content-type");
    if (contentType) forwardHeaders.set("Content-Type", contentType);

    const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
    const body = hasBody ? await req.arrayBuffer() : undefined;

    const upstream = await callPrepBackend(targetPath, {
      method: req.method,
      headers: forwardHeaders,
      body,
    });

    const resHeaders = new Headers();
    for (const [k, v] of upstream.headers.entries()) {
      const low = k.toLowerCase();
      if (low === "transfer-encoding" || low === "content-encoding" || low === "connection") continue;
      resHeaders.set(k, v);
    }

    const buffer = await upstream.arrayBuffer();
    return new Response(buffer, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    console.error("Admin prep proxy error:", err);
    return NextResponse.json(
      { detail: "Interview Prep backend error." },
      { status: 500 },
    );
  }
}

export const GET = handleAdminProxy;
export const POST = handleAdminProxy;
export const PUT = handleAdminProxy;
export const PATCH = handleAdminProxy;
export const DELETE = handleAdminProxy;
