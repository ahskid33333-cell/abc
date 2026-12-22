import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { revokeInvitation } from "@/lib/services/participants";

type Ctx = { params: Promise<{ id: string; invitationId: string }> };

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id, invitationId } = await ctx.params;
    const invitation = await revokeInvitation(user.id, routeParam(id), routeParam(invitationId));
    return jsonOk({ invitation });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
