import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { createInvitation } from "@/lib/services/participants";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const result = await createInvitation(user.id, routeParam(id), await readJson(req));
    return jsonOk(result, { status: 201 });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
