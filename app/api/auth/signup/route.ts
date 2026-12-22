import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, readJson } from "@/lib/api";
import { signupSchema, firstIssue, normalizeEmail } from "@/lib/validation";
import { AppError, toAppError } from "@/lib/errors";
import { findUserByEmailNormalized, insertUser, createSession } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/auth";
import { sessionCookieOptions } from "@/lib/session";
import { rateLimit } from "@/lib/ratelimit";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    rateLimit(`signup:${req.headers.get("x-forwarded-for") || "local"}`, 10, 10 * 60 * 1000);
    const body = await readJson(req);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));
    const name = parsed.data.name.trim();
    const email = parsed.data.email.trim();
    const norm = normalizeEmail(email);

    const existing = await findUserByEmailNormalized(norm);
    if (existing) throw new AppError("EMAIL_TAKEN");
    const user = await insertUser({ name, email, emailNormalized: norm, password: parsed.data.password });
    const token = await insertSession(user.id, req.headers.get("user-agent") || undefined);
    const res = jsonOk({ user });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
