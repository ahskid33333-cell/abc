import { NextResponse, type NextRequest } from "next/server";
import { errorResponseBody, AppError } from "./errors";
import { getCurrentUser } from "./session";
import type { SessionUser } from "./auth";

export function jsonOk(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, { status: 200, ...init });
}

export function jsonError(err: unknown) {
  const { status, body } = errorResponseBody(err);
  return NextResponse.json(body, { status });
}

/** Rejects state-changing requests whose Origin does not match the Host. */
export function assertSameOrigin(req: NextRequest) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;
  const origin = req.headers.get("origin");
  if (!origin) return; // native fetches / server-side calls carry no Origin header
  try {
    const originUrl = new URL(origin);
    const host = req.headers.get("host");
    if (host && originUrl.host !== host) throw new AppError("FORBIDDEN", "Cross-site request blocked.", 403);
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("FORBIDDEN", "Cross-site request blocked.", 403);
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("UNAUTHENTICATED");
  return user;
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return {};
    return body as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || "";
  return value || "";
}
