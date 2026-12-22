import { cookies } from "next/headers";
import { getSessionUserByToken, SESSION_COOKIE, SESSION_TTL_SECONDS, type SessionUser } from "./auth";

export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return getSessionUserByToken(token);
}

export async function getCurrentToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value || null;
}

export function sessionCookieOptions(maxAge: number = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" && process.env.SSWE_INSECURE_COOKIES !== "1",
    path: "/",
    maxAge,
  };
}
