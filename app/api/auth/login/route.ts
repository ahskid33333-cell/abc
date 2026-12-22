import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, readJson } from "@/lib/api";
import { loginSchema, firstIssue, normalizeEmail } from "@/lib/validation";
import { AppError, toAppError } from "@/lib/errors";
import { authenticatePassword, createSession, SESSION_COOKIE } from "@/lib/auth";
import { sessionCookieOptions } from "@/lib/session";
import { rateLimit } from "@/lib/ratelimit";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const ip = req.headers.get("x-forwarded-for") || "local";
    rateLimit(`login:${ip}`, 20, 10 * 60 * 1000);
    const body = await readJson(req);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));
    const norm = normalizeEmail(parsed.data.email);
    rateLimit(`login:${norm}`, 12, 10 * 60 * 1000);
    const user = await authenticatePassword(norm, parsed.data.password);
    const token = await insertSession(user.id, req.headers.get("user-agent") || undefined);
    const res = jsonOk({ user });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
