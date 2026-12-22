import { NextRequest } from "next/server";
import { jsonOk, jsonError, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { getInvitationInfo } from "@/lib/services/participants";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    return jsonOk(await getInvitationInfo(routeParam(token)));
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
