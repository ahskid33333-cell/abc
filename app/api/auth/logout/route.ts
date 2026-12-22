import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { destroySessionByToken, SESSION_COOKIE } from "@/lib/auth";
import { getCurrentToken, sessionCookieOptions } from "@/lib/session";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const token = await getCurrentToken();
    if (token) await destroySessionByToken(token);
    const res = jsonOk({ ok: true });
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(0), maxAge: 0 });
    return res;
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
