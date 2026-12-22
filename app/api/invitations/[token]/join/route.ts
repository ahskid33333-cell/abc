import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, readJson, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { joinViaInvitation } from "@/lib/services/participants";
import { SESSION_COOKIE } from "@/lib/auth";
import { sessionCookieOptions } from "@/lib/session";
import { rateLimit } from "@/lib/ratelimit";

export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  try {
    assertSameOrigin(req);
    const ip = req.headers.get("x-forwarded-for") || "local";
    rateLimit(`join:${ip}`, 30, 10 * 60 * 1000);
    const { token } = await ctx.params;
    const result = await joinViaInvitation(routeParam(token), await readJson(req), req.headers.get("user-agent") || undefined);
    const res = jsonOk({
      user: result.user,
      event_id: result.event_id,
      event_name: result.event_name,
    });
    res.cookies.set(SESSION_COOKIE, result.sessionToken, sessionCookieOptions());
    return res;
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
