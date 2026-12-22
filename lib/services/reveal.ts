import { withSystem } from "../db";
import { AppError, toAppError } from "../errors";
import type { RevealDTO } from "../types";
import { isUuid } from "./common";
import { tickDatabase } from "./tick";

/**
 * Optional identity reveal. Only available once the event is COMPLETED and the
 * organiser enabled identity_reveal_enabled. Enforced in fn_get_reveal.
 */
export async function getReveal(eventId: string, userId: string): Promise<RevealDTO> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  await tickDatabase();
  try {
    const res = await withSystem((q) => q.query<{ r: RevealDTO }>("select fn_get_reveal($1,$2) as r", [eventId, userId]));
    return res.rows[0].r;
  } catch (e) {
    throw toAppError(e);
  }
}
