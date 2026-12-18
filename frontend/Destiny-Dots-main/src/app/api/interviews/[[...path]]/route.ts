import type { NextRequest } from "next/server";
import { proxyDjangoApi } from "@/lib/prep-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handler(req: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await context.params;
  return proxyDjangoApi(req, ["interviews", ...path]);
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
