import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function getBackendBaseUrl(): string {
  return (
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:8000"
  ).replace(/\/$/, "");
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  if (
    path.length < 2 ||
    path[0] !== "v1" ||
    path.some((seg) => !seg || seg === "." || seg === ".." || seg.includes("\\") || seg.includes(".."))
  ) {
    return NextResponse.json(
      { code: "BAD_REQUEST", detail: "Invalid API proxy path." },
      { status: 400 }
    );
  }
  const search = req.nextUrl.search || "";
  const targetUrl = `${getBackendBaseUrl()}/api/${path.join("/")}${search}`;

  const forwardHeaders = new Headers();
  req.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower !== "host" && lower !== "connection" && lower !== "content-length") {
      forwardHeaders.set(key, value);
    }
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 115_000);

  try {
    const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
    const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      signal: controller.signal,
      redirect: "manual",
    });
    clearTimeout(timeout);

    const respHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower !== "transfer-encoding" && lower !== "connection" && lower !== "content-encoding" && lower !== "set-cookie") {
        respHeaders.append(key, value);
      }
    });
    const setCookies = typeof upstream.headers.getSetCookie === "function" ? upstream.headers.getSetCookie() : [];
    for (const cookie of setCookies) {
      respHeaders.append("set-cookie", cookie);
    }
    if (!respHeaders.has("cache-control")) {
      respHeaders.set("Cache-Control", "no-store, private");
    }

    const data = await upstream.arrayBuffer();
    return new NextResponse(data, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err) {
    clearTimeout(timeout);
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        code: isAbort ? "GATEWAY_TIMEOUT" : "UPSTREAM_UNAVAILABLE",
        detail: isAbort
          ? "Backend request timed out after 115s. Asynchronous jobs continue running in the background."
          : "Unable to connect to the audit backend service.",
      },
      { status: isAbort ? 504 : 503 }
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function OPTIONS(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
