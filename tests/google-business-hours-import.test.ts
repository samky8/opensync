import { afterEach, expect, it, vi } from 'vitest';
import { importGoogleBusinessHours } from '@/lib/hours-checker';

vi.mock('@/lib/google-places-quota', () => ({ reserveGooglePlacesRequest: async () => true }));

afterEach(() => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  vi.unstubAllGlobals();
});

it('imports regular public hours and timezone from the matching Google listing', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        places: [
          {
            displayName: { text: 'Juniper & Oak' },
            formattedAddress: '123 King St W, Toronto, ON',
            websiteUri: 'https://juniper.example/menu',
            googleMapsUri: 'https://maps.google.com/example',
            businessStatus: 'OPERATIONAL',
            timeZone: { id: 'America/Toronto' },
            regularOpeningHours: {
              periods: [
                { open: { day: 1, hour: 8 }, close: { day: 1, hour: 17 } },
                { open: { day: 2, hour: 8 }, close: { day: 2, hour: 17 } },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ),
  );
  vi.stubGlobal('fetch', fetchMock);

  const result = await importGoogleBusinessHours({
    name: 'Juniper & Oak',
    address: '123 King St W, Toronto',
    website: 'https://juniper.example',
  });
  const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];
  const body = JSON.parse(String(request.body));

  expect(result).toMatchObject({
    name: 'Juniper & Oak',
    address: '123 King St W, Toronto, ON',
    timezone: 'America/Toronto',
    temporarilyClosed: false,
  });
  expect(result.weekly[0]).toEqual([{ open: '08:00', close: '17:00' }]);
  expect(result.weekly[1]).toEqual([{ open: '08:00', close: '17:00' }]);
  expect(body).toMatchObject({ pageSize: 5, languageCode: 'en' });
  expect(request.headers).toMatchObject({ 'x-goog-api-key': 'test-key' });
  expect((request.headers as Record<string, string>)['x-goog-fieldmask']).toContain(
    'places.regularOpeningHours',
  );
});

it('requires the server-side Places API configuration', async () => {
  await expect(importGoogleBusinessHours({ name: 'Juniper & Oak' })).rejects.toThrow(
    'not configured',
  );
});
