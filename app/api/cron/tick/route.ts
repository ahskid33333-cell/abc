import { NextRequest } from "next/server";
import { jsonOk, jsonError } from "@/lib/api";
import { toAppError, AppError } from "@/lib/errors";
import { runTick } from "@/lib/services/tick";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Server-side scheduler endpoint. When CRON_SECRET is configured, callers must
 * send it in the `x-cron-secret` header (or `Authorization: Bearer <secret>`).
 * Without CRON_SECRET, an authenticated user may trigger a tick (handy for
 * local use); the operation itself is idempotent.
 */
async function handle(req: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    if (secret) {
      const header = req.headers.get("x-cron-secret") || "";
      const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (header !== secret && bearer !== secret) throw new AppError("FORBIDDEN");
    } else {
      const user = await getCurrentUser();
      if (!user) throw new AppError("UNAUTHENTICATED");
    }
    const summary = await runTick();
    return jsonOk({ ok: true, ...summary });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
