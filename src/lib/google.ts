import 'server-only';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { db } from '@/db';
import { connections, jobs, locations } from '@/db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import { appUrl, googleConfigured } from './server';
import { days, type Schedule } from './domain';
type Tokens = { access_token: string; refresh_token?: string; expires_at: number };
export const googleLocationName = /^locations\/[0-9]+$/;
export const businessInformationUrl = 'https://mybusinessbusinessinformation.googleapis.com/v1';
export const businessManageScope = 'https://www.googleapis.com/auth/business.manage';

export function googleOAuthStateHash(state: string) {
  return createHash('sha256').update('opensync:google-oauth:state:').update(state).digest('hex');
}

export function googleOAuthVerifier(state: string) {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(process.env.TOKEN_ENCRYPTION_KEY!, 'hex'),
      Buffer.from(state, 'hex'),
      'opensync:google-oauth:pkce:v1',
      32,
    ),
  ).toString('base64url');
}

export async function changeGoogleConnection<T>(
  locationId: string,
  change: (tx: Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0]) => Promise<T>,
) {
  return db().transaction(async (tx) => {
    await tx
      .select({ id: locations.id })
      .from(locations)
      .where(eq(locations.id, locationId))
      .for('update');
    const result = await change(tx);
    if (result === false) return result;
    await tx
      .update(jobs)
      .set({
        status: 'superseded',
        error: 'Google connection changed. Publish again to send hours.',
      })
      .where(
        and(
          eq(jobs.locationId, locationId),
          eq(jobs.destination, 'google'),
          inArray(jobs.status, ['queued', 'retry']),
        ),
      );
    return result;
  });
}
export function encrypt(value: unknown) {
  const iv = randomBytes(12),
    key = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY || '', 'hex');
  if (key.length !== 32) throw new Error('Token encryption setup required');
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}
export function decrypt(value: string): Tokens {
  const bytes = Buffer.from(value, 'base64'),
    decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(process.env.TOKEN_ENCRYPTION_KEY!, 'hex'),
      bytes.subarray(0, 12),
    );
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString(),
  );
}
export function validState(actual: string | null, expected: string | undefined) {
  if (!actual || !expected) return false;
  const a = Buffer.from(actual),
    b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const redirectUri = () => new URL('/api/google/callback', appUrl()).toString();
export async function tokenExchange(values: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      ...values,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new GoogleTokenError(res.status, body?.error, body?.error_description);
  }
  return (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };
}
export async function googleAccess(
  locationId: string,
  executor: Pick<ReturnType<typeof db>, 'select' | 'update'> = db(),
) {
  assertGoogle();
  const [c] = await executor
    .select()
    .from(connections)
    .where(eq(connections.locationId, locationId));
  if (!c) throw new Error('Google connection not found');
  let token = decrypt(c.encryptedTokens);
  if (token.expires_at < Date.now() + 60000) {
    if (!token.refresh_token) throw new GoogleError(401);
    const renewed = await tokenExchange({
      grant_type: 'refresh_token',
      refresh_token: token.refresh_token,
    });
    token = { ...token, ...renewed, expires_at: Date.now() + renewed.expires_in * 1000 };
    const updated = await executor
      .update(connections)
      .set({ encryptedTokens: encrypt(token) })
      .where(
        and(
          eq(connections.locationId, locationId),
          eq(connections.encryptedTokens, c.encryptedTokens),
        ),
      )
      .returning();
    if (!updated.length) throw new Error('Google connection changed. Refresh and try again.');
    return { connection: updated[0], token: token.access_token };
  }
  return { connection: c, token: token.access_token };
}
export class GoogleError extends Error {
  constructor(
    public status: number,
    message?: string,
  ) {
    super(
      message ??
        (
          {
            400: 'Google rejected the hours. Review the schedule and the listing before publishing again.',
            401: 'Google authorization expired or was revoked. Reconnect the Google account.',
            403: 'Google denied access. Check that this account manages the listing and that the Business Profile API is enabled.',
            404: 'Google location not found. Choose the listing again under Connections.',
            429: 'Google rate limit reached. The request can be retried.',
          } as Record<number, string>
        )[status] ??
        `Google request failed (${status})`,
    );
  }
}
export class GoogleTokenError extends GoogleError {
  readonly providerCode: string;
  readonly detail?: 'pkce' | 'redirect_uri';

  constructor(
    public httpStatus: number,
    code: unknown,
    description: unknown,
  ) {
    const clientRejected =
      code === 'invalid_client' || code === 'unauthorized_client' || code === 'deleted_client';
    super(
      clientRejected ? 403 : code === 'invalid_grant' ? 401 : httpStatus,
      clientRejected
        ? 'Google rejected OpenSync’s OAuth client credentials. The OpenSync deployment configuration needs to be corrected.'
        : undefined,
    );
    this.providerCode =
      clientRejected ||
      code === 'invalid_grant' ||
      code === 'invalid_request' ||
      code === 'redirect_uri_mismatch'
        ? code
        : 'unclassified';
    if (
      code === 'redirect_uri_mismatch' ||
      (typeof description === 'string' && /redirect[_ ]uri/i.test(description))
    )
      this.detail = 'redirect_uri';
    if (
      typeof description === 'string' &&
      /code[_ ]verifier|code[_ ]challenge|PKCE/i.test(description)
    )
      this.detail = 'pkce';
  }
}
export async function googleFetch(path: string, token: string, init?: RequestInit) {
  const res = await fetch(path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new GoogleError(res.status);
  return res.json();
}
const clock = (v: string) => ({ hours: Number(v.slice(0, 2)), minutes: Number(v.slice(3)) });
const gDate = (v: string) => {
  const [year, month, day] = v.split('-').map(Number);
  return { year, month, day };
};
export function googleHours(s: Schedule) {
  const periods = s.weekly.flatMap((ints, d) =>
    ints.map((i) => ({
      openDay: days[d].toUpperCase(),
      openTime: clock(i.open),
      closeDay: days[(d + (i.close < i.open ? 1 : 0)) % 7].toUpperCase(),
      closeTime: clock(i.close),
    })),
  );
  const specialHourPeriods: unknown[] = [];
  for (const e of s.exceptions) {
    let date = e.start;
    let count = 0;
    while (date <= e.end) {
      if (++count > 366) throw new Error('Google special date range limit is 366 days');
      if (!e.intervals.length) specialHourPeriods.push({ startDate: gDate(date), closed: true });
      for (const i of e.intervals) {
        const end = new Date(`${date}T12:00:00Z`);
        if (i.close < i.open) end.setUTCDate(end.getUTCDate() + 1);
        specialHourPeriods.push({
          startDate: gDate(date),
          endDate: gDate(end.toISOString().slice(0, 10)),
          openTime: clock(i.open),
          closeTime: clock(i.close),
          closed: false,
        });
      }
      const next = new Date(`${date}T12:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      date = next.toISOString().slice(0, 10);
    }
  }
  return { regularHours: { periods }, specialHours: { specialHourPeriods } };
}
export function googleHoursUpdate(schedule: Schedule) {
  if (!schedule.weekly.some((day) => day.length)) {
    throw new GoogleError(
      400,
      'Google requires regular opening hours for this update. Add weekly hours or publish to your website only.',
    );
  }
  for (const exception of schedule.exceptions) {
    if (exception.intervals.some(({ open, close }) => close < open && close >= '12:00')) {
      throw new GoogleError(
        400,
        `Google special hours for ${exception.start} must end before noon if they continue into the next day.`,
      );
    }
  }
  return googleHours(schedule);
}
export async function googleDisconnect(id: string) {
  return changeGoogleConnection(id, async (tx) => {
    const [c] = await tx.select().from(connections).where(eq(connections.locationId, id));
    if (!c) return;
    const token = decrypt(c.encryptedTokens);
    const res = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: token.refresh_token || token.access_token }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok && res.status !== 400)
      throw new Error('Google token revocation failed. Try again before disconnecting.');
    await tx.delete(connections).where(eq(connections.locationId, id));
    return c;
  });
}
export function assertGoogle() {
  if (!googleConfigured())
    throw new Error(
      'Google integration setup required: credentials, token key, cron secret, and API approval',
    );
}
