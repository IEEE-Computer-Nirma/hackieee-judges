import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * The portal's own passwords. An admin sets one next to a judge's email; it opens this portal
 * and nothing on the main site. Only the hash is stored, so nobody can read a password back.
 */

// One of OWASP's recommended settings: 32 MB of memory per try.
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) => (error ? reject(error) : resolve(key)))
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return [salt, await derive(password, salt)].map((part) => part.toString("base64url")).join(".");
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(".").map((part) => Buffer.from(part, "base64url"));
  return timingSafeEqual(await derive(password, salt), key);
}

export interface Session {
  judgeId: string;
  /** The password this session was opened with. A new password ends it. */
  setAt: number;
  until: number;
}

const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(`judging-session:${payload}`).digest();

export function writeSession(session: Session, secret: string): string {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${sign(payload, secret).toString("base64url")}`;
}

/** Null unless this server signed it and it hasn't run out. */
export function readSession(cookie: string | undefined, secret: string): Session | null {
  const [payload, signature] = cookie?.split(".") ?? [];
  if (!payload || !signature) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(payload, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const session = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
  return session.until > Date.now() ? session : null;
}
