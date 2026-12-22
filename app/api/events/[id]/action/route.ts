import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson, routeParam } from "@/lib/api";
import { toAppError, AppError } from "@/lib/errors";
import {
  archiveEvent,
  cancelEvent,
  closeRegistration,
  completeEvent,
  publishEvent,
  releaseEvent,
} from "@/lib/services/events";

/**
 * Single organiser action endpoint:
 *   POST /api/events/:id/action  { action: "publish" | "close_registration" |
 *     "cancel" | "complete" | "archive" | "release" }
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id: rawId } = await ctx.params;
    const id = routeParam(rawId);
    const body = await readJson(req);
    const action = String(body.action || "");
    switch (action) {
      case "publish":
        return jsonOk({ event: await publishEvent(user.id, id) });
      case "close_registration":
        return jsonOk({ event: await closeRegistration(user.id, id) });
      case "cancel":
        return jsonOk({ event: await cancelEvent(user.id, id) });
      case "complete":
        return jsonOk({ result: await completeEvent(user.id, id) });
      case "archive":
        return jsonOk({ event: await archiveEvent(user.id, id) });
      case "release":
        return jsonOk({ result: await releaseEvent(user.id, id) });
      default:
        throw new AppError("INVALID_INPUT", "Unknown action.");
    }
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
