import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { withdrawOwnParticipation } from "@/lib/services/participants";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const result = await withdrawOwnParticipation(user.id, routeParam(id));
    return jsonOk({ result });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
