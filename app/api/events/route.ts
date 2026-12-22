import { NextRequest } from "next/server";
import { jsonOk, jsonError, assertSameOrigin, requireUser, readJson } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { createEvent, listOrganiserEvents } from "@/lib/services/events";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    return jsonOk({ events: await listOrganiserEvents(user.id) });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const event = await createEvent(user.id, await readJson(req));
    return jsonOk({ event }, { status: 201 });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
