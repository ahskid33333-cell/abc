import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { sendReminders } from "@/lib/services/reminders";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const summary = await sendReminders(user.id, routeParam(id));
    return jsonOk({ summary });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
