import { NextRequest } from "next/server";
import { jsonOk, jsonError, requireUser, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { getParticipantView } from "@/lib/services/messages";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    return jsonOk(await getParticipantView(routeParam(id), user.id));
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
