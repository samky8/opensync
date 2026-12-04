import { describe, it, expect, vi, afterEach } from 'vitest';
vi.mock('../src/db', () => ({ db: vi.fn() }));
vi.mock('../src/lib/server', () => ({
  appUrl: () => 'https://example.com',
  googleConfigured: () => true,
}));
import {
  googleHours,
  googleHoursUpdate,
  validState,
  encrypt,
  decrypt,
  googleFetch,
  GoogleError,
  tokenExchange,
} from '../src/lib/google';
import { defaultSchedule } from '../src/lib/domain';
afterEach(() => vi.unstubAllGlobals());
describe('Google contract', () => {
  it('validates OAuth state including missing and different length', () => {
    expect(validState(null, undefined)).toBe(false);
    expect(validState('abc', 'abcd')).toBe(false);
    expect(validState('abc', 'abd')).toBe(false);
    expect(validState('abc', 'abc')).toBe(true);
  });
  it('encrypts tokens with authenticated encryption and rejects tampering', () => {
    process.env.TOKEN_ENCRYPTION_KEY = 'a'.repeat(64);
    const token = { access_token: 'secret', expires_at: 100 };
    const encoded = encrypt(token);
    expect(encoded).not.toContain('secret');
    expect(decrypt(encoded)).toEqual(token);
    const bytes = Buffer.from(encoded, 'base64');
    bytes[30] ^= 1;
    expect(() => decrypt(bytes.toString('base64'))).toThrow();
  });
  it('maps only hours fields with overnight close day and explicit closure', () => {
    const s = defaultSchedule();
    s.weekly[6] = [{ open: '20:00', close: '02:00' }];
    s.exceptions = [
      { id: 'x', start: '2026-12-25', end: '2026-12-26', label: 'Holiday', intervals: [] },
    ];
    const mapped = googleHours(s);
    expect(Object.keys(mapped)).toEqual(['regularHours', 'specialHours']);
    expect(mapped.regularHours.periods.at(-1)).toMatchObject({
      openDay: 'SUNDAY',
      closeDay: 'MONDAY',
      closeTime: { hours: 2, minutes: 0 },
    });
    expect(mapped.specialHours.specialHourPeriods).toHaveLength(2);
    expect(mapped.specialHours.specialHourPeriods[0]).toEqual({
      startDate: { year: 2026, month: 12, day: 25 },
      closed: true,
    });
  });
  it('distinguishes transient failures and authorization failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 429 })));
    await expect(googleFetch('https://example.com', 'secret')).rejects.toMatchObject({
      status: 429,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
    await expect(googleFetch('https://example.com', 'secret')).rejects.toBeInstanceOf(GoogleError);
  });
  it('distinguishes a rejected OAuth client from a rejected code without exposing the response text', async () => {
    const provider = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ error: 'invalid_client' }, { status: 401 }))
      .mockResolvedValueOnce(
        Response.json(
          { error: 'invalid_grant', error_description: 'code_verifier rejected: private code' },
          { status: 400 },
        ),
      );
    vi.stubGlobal('fetch', provider);
    const exchange = () => tokenExchange({ grant_type: 'authorization_code', code: 'test-code' });
    await expect(exchange()).rejects.toMatchObject({
      status: 403,
      httpStatus: 401,
      providerCode: 'invalid_client',
    });
    const error = await exchange().catch((failure) => failure);
    expect(error).toMatchObject({
      status: 401,
      httpStatus: 400,
      providerCode: 'invalid_grant',
      detail: 'pkce',
    });
    expect(error.message).not.toContain('private code');
  });
  it('checks Google limits before queuing a listing update', () => {
    const schedule = defaultSchedule();
    schedule.exceptions = [
      {
        id: 'night',
        start: '2026-12-25',
        end: '2026-12-25',
        label: 'Christmas',
        intervals: [{ open: '20:00', close: '12:00' }],
      },
    ];
    expect(() => googleHoursUpdate(schedule)).toThrow(/end before noon/);
    schedule.exceptions[0].intervals[0].close = '11:59';
    expect(googleHoursUpdate(schedule).specialHours.specialHourPeriods[0]).toMatchObject({
      endDate: { year: 2026, month: 12, day: 26 },
      closeTime: { hours: 11, minutes: 59 },
    });
    schedule.weekly = schedule.weekly.map(() => []);
    expect(() => googleHoursUpdate(schedule)).toThrow(/regular opening hours/);
  });
});
