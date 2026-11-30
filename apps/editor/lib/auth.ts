import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { and, eq, gt, isNull, lt } from 'drizzle-orm';
import { db, schema } from './db';
import type { User } from './db/schema';

const SESSION_COOKIE = 'convergence_session';
const SESSION_DAYS = 30;
const LINK_MINUTES = 15;

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

/**
 * Creates a one-time sign-in token for an invited email. Returns null for an
 * email that isn't invited; the caller shows the same message either way, so
 * the form doesn't reveal who has access.
 */
export async function createLoginToken(email: string): Promise<{ token: string; user: User } | null> {
  const user = await findOrBootstrap(normaliseEmail(email));
  if (!user) return null;
  // clear this user's expired links while we're here
  await db.delete(schema.loginTokens).where(and(eq(schema.loginTokens.userId, user.id), lt(schema.loginTokens.expiresAt, new Date())));
  const token = newToken();
  await db.insert(schema.loginTokens).values({
    tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000),
  });
  return { token, user };
}

/**
 * Emails in CONVERGENCE_ADMINS (comma-separated) are draft42 staff: they're
 * created as staff the first time they ask to sign in, so a new deployment
 * needs no database setup by hand. Everyone else must be invited.
 */
export function adminEmails(): string[] {
  return (process.env.CONVERGENCE_ADMINS ?? '').split(',').map(normaliseEmail).filter(Boolean);
}

async function findOrBootstrap(email: string): Promise<User | null> {
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  const admin = adminEmails().includes(email);
  if (user) {
    if (admin && user.role !== 'staff') {
      const [up] = await db.update(schema.users).set({ role: 'staff' }).where(eq(schema.users.id, user.id)).returning();
      return up;
    }
    return user;
  }
  if (!admin) return null;
  const [created] = await db.insert(schema.users).values({ email, role: 'staff' }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(schema.users).where(eq(schema.users.email, email)))[0] ?? null;
}

/** Uses up a sign-in token and starts a session. False if the link is unknown, used or expired. */
export async function redeemLoginToken(token: string): Promise<boolean> {
  const [row] = await db.update(schema.loginTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.loginTokens.tokenHash, sha256(token)), isNull(schema.loginTokens.usedAt), gt(schema.loginTokens.expiresAt, new Date())))
    .returning();
  if (!row) return false;

  const sessionId = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(schema.sessions).values({ idHash: sha256(sessionId), userId: row.userId, expiresAt });
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, row.userId));
  (await cookies()).set(SESSION_COOKIE, sessionId, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', expires: expiresAt,
  });
  return true;
}

/** The signed-in user, or null. */
export async function currentUser(): Promise<User | null> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const [row] = await db.select({ user: schema.users }).from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(and(eq(schema.sessions.idHash, sha256(id)), gt(schema.sessions.expiresAt, new Date())));
  return row?.user ?? null;
}

/** The signed-in staff member; anyone else gets a 404. */
export async function requireStaff(): Promise<User> {
  const user = await requireUser();
  if (user.role !== 'staff') notFound();
  return user;
}

/** The signed-in user; sends anyone else to the sign-in page. */
export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}

export async function endSession() {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (id) await db.delete(schema.sessions).where(eq(schema.sessions.idHash, sha256(id)));
  jar.delete(SESSION_COOKIE);
}

export { SESSION_COOKIE };
