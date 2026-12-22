import { NextRequest } from "next/server";
import { jsonOk, jsonError, requireUser, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { getReveal } from "@/lib/services/reveal";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const reveal = await getReveal(routeParam(id), user.id);
    return jsonOk({ reveal });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
