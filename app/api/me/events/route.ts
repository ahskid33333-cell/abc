import { jsonOk, jsonError, requireUser } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { withSystem } from "@/lib/db";
import { tickDatabase } from "@/lib/services/tick";
import type { MyEventDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    await tickDatabase();
    const res = await withSystem((q) =>
      q.query<{ r: MyEventDTO[] }>("select fn_my_events($1) as r", [user.id])
    );
    return jsonOk({ events: res.rows[0].r, user });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
