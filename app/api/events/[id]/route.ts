import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { getAdminView, updateEvent } from "@/lib/services/events";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    return jsonOk(await getAdminView(user.id, routeParam(id)));
  } catch (e) {
    return jsonError(toAppError(e));
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const event = await updateEvent(user.id, routeParam(id), await readJson(req));
    return jsonOk({ event });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
