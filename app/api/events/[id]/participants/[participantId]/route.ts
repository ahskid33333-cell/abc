import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { removeParticipant, withdrawParticipant } from "@/lib/services/participants";

type Ctx = { params: Promise<{ id: string; participantId: string }> };

/** Remove a participant (allowed only before assignments are generated). */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id, participantId } = await ctx.params;
    await removeParticipant(user.id, routeParam(id), routeParam(participantId));
    return jsonOk({ ok: true });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}

/** Controlled withdrawal after assignments: { action: "withdraw" }. */
export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id, participantId } = await ctx.params;
    const body = await readJson(req);
    if (String(body.action || "") !== "withdraw") {
      return jsonOk({ result: { status: "UNCHANGED", requires_regeneration: false } });
    }
    const result = await withdrawParticipant(user.id, routeParam(id), routeParam(participantId));
    return jsonOk({ result });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
