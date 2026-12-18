import type { NextRequest } from "next/server";
import { app as prepApp } from "@/prep-backend/app";

export async function callPrepBackend(path: string, init?: RequestInit): Promise<Response> {
  const url = `http://localhost${path.startsWith("/") ? path : `/${path}`}`;
  return prepApp.fetch(new Request(url, init));
}

export async function proxyDjangoApi(req: NextRequest, segments: string[]) {
  const cleanSegments = segments.filter(Boolean).map((seg) => encodeURIComponent(seg));
  const joined = cleanSegments.join("/");
  const targetPath = `/api/${joined}${joined ? "/" : ""}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  for (const [k, v] of req.headers.entries()) {
    const low = k.toLowerCase();
    if (low === "host" || low === "connection" || low === "content-length" || low === "cookie") continue;
    forwardHeaders.set(k, v);
  }

  const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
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

    const resBuffer = await upstream.arrayBuffer();
    return new Response(resBuffer, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    console.error("Embedded prep backend error:", err);
    return Response.json(
      { detail: "Interview Preparation backend encountered an internal error." },
      { status: 500 },
    );
  }
}
