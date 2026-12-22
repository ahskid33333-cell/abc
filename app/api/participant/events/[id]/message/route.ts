import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { saveMessage } from "@/lib/services/messages";

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const result = await saveMessage(routeParam(id), user.id, await readJson(req));
    return jsonOk(result);
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
