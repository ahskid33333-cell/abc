import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson, routeParam } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { generateAssignments, recoverAssignments } from "@/lib/services/assignments";

type Ctx = { params: Promise<{ id: string }> };

/** Initial assignment generation (organiser only; closes registration atomically). */
export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const result = await generateAssignments(user.id, routeParam(id));
    return jsonOk({ result });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}

/** Controlled recovery after a withdrawal: requires { confirm: true }. */
export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const result = await recoverAssignments(user.id, routeParam(id), await readJson(req));
    return jsonOk({ result });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
