import { afterEach, expect, it, vi } from 'vitest';
import { checkBusinessHours, parseWebsiteHours } from '@/lib/hours-checker';
import { reserveGooglePlacesRequest } from '@/lib/google-places-quota';

vi.mock('@/lib/google-places-quota', () => ({ reserveGooglePlacesRequest: vi.fn(async () => true) }));

afterEach(() => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  vi.unstubAllGlobals();
});

it('extracts structured business hours and the business name', () => {
  const result = parseWebsiteHours(`
    <html><head><title>Fallback name</title></head><body>
      <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@type": "CafeOrCoffeeShop",
          "name": "Juniper &amp; Oak",
          "openingHoursSpecification": [{
            "@type": "OpeningHoursSpecification",
            "dayOfWeek": ["https://schema.org/Monday", "https://schema.org/Tuesday"],
            "opens": "08:00",
            "closes": "17:00"
          }]
        }
      </script>
    </body></html>
  `);

  expect(result.name).toBe('Juniper & Oak');
  expect(result.hours).toEqual(['Mon, Tue: 08:00–17:00']);
  expect(result.hasStructuredHours).toBe(true);
});

it('falls back to visible hours and detects a live status', () => {
  const result = parseWebsiteHours(`
    <html><head><title>North Star Bakery | Toronto</title></head><body>
      <p>Monday: 9:00 AM - 5:00 PM</p>
      <p>Tuesday: Closed</p>
      <span>Open now</span>
    </body></html>
  `);

  expect(result.name).toBe('North Star Bakery');
  expect(result.hours).toEqual(['Monday: 9:00 AM - 5:00 PM', 'Tuesday: Closed']);
  expect(result.hasStructuredHours).toBe(false);
  expect(result.hasLiveStatus).toBe(true);
  expect(result.openNow).toBe(true);
});

it('refuses to fetch private network addresses', async () => {
  const result = await checkBusinessHours('http://127.0.0.1:3000');
  const website = result.findings.find((finding) => finding.source === 'website');

  expect(website?.status).toBe('Unavailable');
  expect(website?.detail).toContain('Private network');
});

it('does not call Google when the quota is exhausted or unavailable', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.mocked(reserveGooglePlacesRequest)
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce(new Error('Database unavailable'));
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const capped = await checkBusinessHours('Juniper & Oak Toronto');
    expect(capped.findings[0]?.detail).toContain('paused until next month');
    const unavailable = await checkBusinessHours('Juniper & Oak Toronto');
    expect(unavailable.findings[0]?.detail).toContain('temporarily unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    errorLog.mockRestore();
  }
});

it('reads live hours and temporary closure status from Google Business Profile', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        places: [
          {
            displayName: { text: 'Juniper & Oak' },
            businessStatus: 'CLOSED_TEMPORARILY',
            currentOpeningHours: {
              openNow: false,
              weekdayDescriptions: ['Monday: 8:00 AM–5:00 PM'],
            },
            utcOffsetMinutes: -300,
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ),
  );
  vi.stubGlobal('fetch', fetchMock);

  const result = await checkBusinessHours('Juniper & Oak Toronto');
  const google = result.findings.find((finding) => finding.source === 'google');
  const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];

  expect(result.name).toBe('Juniper & Oak');
  expect(result.schedule.source).toBe('Google Business Profile');
  expect(result.googleMatch).toEqual({
    name: 'Juniper & Oak',
    address: undefined,
    mapsUrl: undefined,
  });
  expect(result.schedule.temporarilyClosed).toBe(true);
  expect(result.schedule.openNow).toBe(false);
  expect(google?.status).toBe('Temporarily closed');
  expect(request.headers).toMatchObject({
    'x-goog-api-key': 'test-key',
  });
  expect((request.headers as Record<string, string>)['x-goog-fieldmask']).toContain(
    'places.businessStatus',
  );
});

it('uses a Google Maps URL as an explicit listing override', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        places: [
          {
            displayName: { text: 'Correct Coffee' },
            formattedAddress: '22 Front St, Toronto, ON',
            googleMapsUri: 'https://maps.google.com/?cid=correct',
            regularOpeningHours: { weekdayDescriptions: ['Monday: 9:00 AMâ€“5:00 PM'] },
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ),
  );
  vi.stubGlobal('fetch', fetchMock);

  const result = await checkBusinessHours(
    'https://www.google.com/maps/place/Correct+Coffee/@43.1,-79.1,15z',
  );
  const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];

  expect(JSON.parse(String(request.body)).textQuery).toBe('Correct Coffee');
  expect(JSON.parse(String(request.body)).locationBias).toEqual({
    circle: {
      center: { latitude: 43.1, longitude: -79.1 },
      radius: 1_000,
    },
  });
  expect(result.name).toBe('Correct Coffee');
  expect(result.googleMatch).toEqual({
    name: 'Correct Coffee',
    address: '22 Front St, Toronto, ON',
    mapsUrl: 'https://maps.google.com/?cid=correct',
  });
});

it('treats all-week midnight-to-midnight Google hours as temporarily closed', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          places: [
            {
              displayName: { text: 'Closed Cafe' },
              businessStatus: 'OPERATIONAL',
              regularOpeningHours: {
                weekdayDescriptions: ['Mon, Tue, Wed, Thu, Fri, Sat, Sun: 00:00–00:00'],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ),
  );

  const result = await checkBusinessHours('Closed Cafe Toronto');

  expect(result.schedule.temporarilyClosed).toBe(true);
  expect(result.schedule.openNow).toBe(false);
  expect(result.findings[0]).toMatchObject({
    source: 'google',
    status: 'Temporarily closed',
    tone: 'warn',
  });
});
