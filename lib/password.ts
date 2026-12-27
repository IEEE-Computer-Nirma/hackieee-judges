import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The portal's own passwords. An admin gives one to each judge and can look it up again, so it is
 * encrypted, not hashed: this server can read it, the database on its own can't. It opens this
 * portal and nothing on the main site.
 */
const keyFrom = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "", "judging-password", 32));

export function encryptPassword(password: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return [iv, body, cipher.getAuthTag()].map((part) => part.toString("base64url")).join(".");
}

/** Null when the server's key has changed since. An admin then sets the password again. */
export function decryptPassword(stored: string, secret: string): string | null {
  try {
    const [iv, body, tag] = stored.split(".").map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** A space picked up while copying doesn't count. */
const digest = (password: string) => createHash("sha256").update(password.normalize("NFKC").trim()).digest();
export const samePassword = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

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
