import type { NextRequest } from "next/server";

export async function proxyDjangoApi(req: NextRequest, segments: string[]) {
  const backend = (process.env.PREP_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
  const cleanSegments = segments.filter(Boolean).map((seg) => encodeURIComponent(seg));
  const joined = cleanSegments.join("/");
  // Django REST routes always expect a trailing slash.
  const targetUrl = `${backend}/api/${joined}${joined ? "/" : ""}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  for (const [k, v] of req.headers.entries()) {
    const low = k.toLowerCase();
    if (low === "host" || low === "connection" || low === "content-length" || low === "cookie") continue;
    forwardHeaders.set(k, v);
  }

  const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body,
      redirect: "manual",
      cache: "no-store",
    });

    const resHeaders = new Headers();
    for (const [k, v] of upstream.headers.entries()) {
      const low = k.toLowerCase();
      if (low === "transfer-encoding" || low === "content-encoding" || low === "connection") continue;
      resHeaders.set(k, v);
    }

    const resBuffer = await upstream.arrayBuffer();
    return new Response(resBuffer, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch {
    return Response.json(
      { detail: "Interview Preparation backend is unreachable on port 8000." },
      { status: 502 },
    );
  }
}
