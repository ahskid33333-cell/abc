import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { withSystem, type Queryable } from "./db";
import { AppError } from "./errors";

const scrypt = promisify(scryptCb) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number
) => Promise<Buffer>;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export const SESSION_COOKIE = "sswe_session";
export const SESSION_TTL_DAYS = 30;
export const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, KEY_LEN);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const salt = Buffer.from(parts[4], "hex");
    const expected = Buffer.from(parts[5], "hex");
    const derived = await scrypt(password, salt, expected.length);
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected) && Number(parts[1]) === SCRYPT_N;
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function newInvitationToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Inserts a session row using an existing transaction/queryable and returns the opaque cookie token. */
export async function insertSession(q: Queryable, userId: string, userAgent?: string): Promise<string> {
  const token = newSessionToken();
  const expires = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await q.query(
    `insert into sessions(user_id, token_hash, expires_at, user_agent)
     values ($1, $2, $3, $4)`,
    [userId, hashToken(token), expires, (userAgent || "").slice(0, 300) || null]
  );
  return token;
}

/** Creates a server-side session row and returns the opaque cookie token. */
export async function createSession(userId: string, userAgent?: string): Promise<string> {
  return withSystem((q) => insertSession(q, userId, userAgent));
}

export async function getSessionUserByToken(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token || token.length < 20) return null;
  return withSystem(async (q) => {
    const res = await q.query<{ id: string; email: string; name: string }>(
      `select u.id, u.email, u.name
       from sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now()`,
      [hashToken(token)]
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return { id: row.id, email: row.email, name: row.name };
  });
}

export async function destroySessionByToken(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await withSystem(async (q) => {
    await q.query("delete from sessions where token_hash = $1", [hashToken(token)]);
  });
}

/** Removes expired sessions (housekeeping, called from the scheduler). */
export async function purgeExpiredSessions(): Promise<number> {
  return withSystem(async (q) => {
    const r = await q.query("delete from sessions where expires_at <= now() returning id");
    return r.rows.length;
  });
}

/** Creates a user account (organiser signup or first-time participant registration). */
export async function insertUser(input: {
  name: string;
  email: string;
  emailNormalized: string;
  password: string;
}): Promise<SessionUser> {
  const hash = await hashPassword(input.password);
  return withSystem(async (q) => {
    const res = await q.query<{ id: string; email: string; name: string }>(
      `insert into users(name, email, email_normalized, password_hash)
       values ($1, $2, $3, $4)
       returning id, email, name`,
      [input.name.trim(), input.email.trim(), input.emailNormalized, hash]
    );
    return res.rows[0];
  });
}

export async function findUserByEmailNormalized(emailNormalized: string) {
  return withSystem(async (q) => {
    const res = await q.query<{ id: string; email: string; name: string; password_hash: string }>(
      "select id, email, name, password_hash from users where email_normalized = $1",
      [emailNormalized]
    );
    return res.rows[0] || null;
  });
}

/**
 * Authenticates an email/password pair. Uses a dummy scrypt run for unknown
 * emails so response timing does not reveal whether an account exists.
 */
export async function authenticatePassword(emailNormalized: string, password: string): Promise<SessionUser> {
  const user = await findUserByEmailNormalized(emailNormalized);
  if (!user) {
    await hashPassword(password);
    throw new AppError("INVALID_CREDENTIALS");
  }
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) throw new AppError("INVALID_CREDENTIALS");
  return { id: user.id, email: user.email, name: user.name };
}

export async function changePassword(userId: string, newPassword: string): Promise<void> {
  const hash = await hashPassword(newPassword);
  await withSystem(async (q) => {
    await q.query("update users set password_hash = $1, updated_at = now() where id = $2", [hash, userId]);
    await q.query("delete from sessions where user_id = $1", [userId]);
  });
}
