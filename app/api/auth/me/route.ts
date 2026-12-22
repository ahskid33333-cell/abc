import { jsonOk, jsonError } from "@/lib/api";
import { toAppError } from "@/lib/errors";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return jsonOk({ user });
  } catch (e) {
    return jsonError(toAppError(e));
  }
}
