import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { getMyLetter, markLetterRead } from "@/lib/services/messages";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const letter = await getMyLetter(routeParam(id), user.id);
    return jsonOk({ letter });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}

/** Marks the caller's own delivered letter as read. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const body = await readJson(req);
    if (String(body.action || "") !== "read") return jsonOk({ read_at: null });
    const result = await markLetterRead(routeParam(id), user.id);
    return jsonOk(result);
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
