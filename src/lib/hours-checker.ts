import 'server-only';

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { reserveGooglePlacesRequest } from './google-places-quota';
import { weeklyFromGooglePeriods, type GoogleHoursPeriod } from './google-hours-import';
import type { Interval } from './domain';

const MAX_INPUT_LENGTH = 300;
const MAX_HTML_BYTES = 1_500_000;
const REQUEST_TIMEOUT_MS = 8_000;

export type CheckTone = 'good' | 'warn' | 'neutral';

export type CheckFinding = {
  source: 'google' | 'website' | 'hours' | 'status';
  label: string;
  detail: string;
  status: string;
  tone: CheckTone;
};

export type BusinessHoursCheck = {
  name: string;
  checkedUrl?: string;
  googleMatch?: {
    name: string;
    address?: string;
    mapsUrl?: string;
  };
  findings: CheckFinding[];
  schedule: CheckSchedule;
};

export type CheckSchedule = {
  source: 'Google Business Profile' | 'Business website' | 'Public scan';
  openNow: boolean | null;
  temporarilyClosed: boolean;
  today: { day: string; hours: string };
  tomorrow: { day: string; hours: string };
};

export type ParsedWebsiteHours = {
  name?: string;
  hours: string[];
  hasStructuredHours: boolean;
  hasLiveStatus: boolean;
  openNow: boolean | null;
};

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;
}

function decodeHtml(value: string) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&#(d+);/g, (_, code: string) => String.fromCodePoint(Number(code)));
}

function compact(value: string) {
  return decodeHtml(value).replace(/\s+/g, ' ').trim();
}

function dayLabel(value: unknown) {
  const text = typeof value === 'string' ? value : '';
  return text.replace(/^https?:\/\/schema\.org\//i, '').slice(0, 3);
}

function formatSpecification(value: JsonRecord) {
  const days = Array.isArray(value.dayOfWeek) ? value.dayOfWeek : [value.dayOfWeek];
  const dayText = days.map(dayLabel).filter(Boolean).join(', ');
  const opens = typeof value.opens === 'string' ? value.opens : '';
  const closes = typeof value.closes === 'string' ? value.closes : '';
  if (!dayText || (!opens && !closes)) return undefined;
  return `${dayText}: ${opens || '—'}–${closes || '—'}`;
}

function walkJson(value: unknown, visit: (record: JsonRecord) => void) {
  if (Array.isArray(value)) {
    value.forEach((item) => walkJson(item, visit));
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  visit(record);
  Object.values(record).forEach((item) => {
    if (item && typeof item === 'object') walkJson(item, visit);
  });
}

/** Parse published hours without executing any code from the checked website. */
export function parseWebsiteHours(html: string): ParsedWebsiteHours {
  const hours = new Set<string>();
  let name: string | undefined;
  let hasStructuredHours = false;

  for (const match of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const data: unknown = JSON.parse(match[1].trim());
      walkJson(data, (record) => {
        const rawType = record['@type'];
        const types = Array.isArray(rawType) ? rawType : [rawType];
        const publishesHours =
          record.openingHours !== undefined || record.openingHoursSpecification !== undefined;
        const isBusiness = types.some(
          (type) =>
            typeof type === 'string' && /business|organization|store|restaurant/i.test(type),
        );
        if ((isBusiness || publishesHours) && !name && typeof record.name === 'string')
          name = compact(record.name);

        const rawHours = record.openingHours;
        if (typeof rawHours === 'string') {
          hours.add(compact(rawHours));
          hasStructuredHours = true;
        } else if (Array.isArray(rawHours)) {
          rawHours.forEach((item) => {
            if (typeof item === 'string') hours.add(compact(item));
          });
          hasStructuredHours = rawHours.length > 0 || hasStructuredHours;
        }

        const specifications = Array.isArray(record.openingHoursSpecification)
          ? record.openingHoursSpecification
          : [record.openingHoursSpecification];
        specifications.forEach((item) => {
          const specification = asRecord(item);
          const formatted = specification && formatSpecification(specification);
          if (formatted) {
            hours.add(formatted);
            hasStructuredHours = true;
          }
        });
      });
    } catch {
      // Invalid JSON-LD should not prevent checking visible page content.
    }
  }

  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (!name && title) name = compact(title).split(/\s+[|–—-]\s+/)[0];

  if (hours.size === 0) {
    const textLines = html
      .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?\s*>|<\/p>|<\/li>|<\/div>|<\/tr>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .split(/\n+/)
      .map(compact)
      .filter(
        (line) =>
          /\b(mon(day)?|tue(sday)?|wed(nesday)?|thu(rsday)?|fri(day)?|sat(urday)?|sun(day)?)\b/i.test(
            line,
          ) && /\b(\d{1,2}(:\d{2})?\s*(am|pm)|\d{1,2}:\d{2}|closed|open 24)/i.test(line),
      );
    textLines.slice(0, 7).forEach((line) => hours.add(line.slice(0, 180)));
  }

  return {
    name,
    hours: [...hours].filter(Boolean).slice(0, 7),
    hasStructuredHours,
    hasLiveStatus:
      /opensync\.ca\/embed|data-(?:view|type)=["']status["']|\b(open now|closed now)\b/i.test(html),
    openNow: /\bopen now\b/i.test(html) ? true : /\bclosed now\b/i.test(html) ? false : null,
  };
}

function isPrivateAddress(address: string) {
  const normalized = address.toLowerCase().replace(/^::ffff:/, '');
  if (normalized === '::1' || normalized === '::' || normalized.startsWith('fe80:')) return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  const parts = normalized.split('.').map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return false;
  return (
    parts[0] === 0 ||
    parts[0] === 10 ||
    parts[0] === 127 ||
    (parts[0] === 169 && parts[1] === 254) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    parts[0] >= 224
  );
}

async function assertPublicUrl(url: URL) {
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Only public HTTP or HTTPS website URLs can be checked.');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new Error('Local websites cannot be checked.');
  }
  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('Private network addresses cannot be checked.');
  }
}

function websiteUrl(input: string) {
  const candidate = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const url = new URL(candidate);
    if (!url.hostname.includes('.') && !isIP(url.hostname)) return undefined;
    if (/^(?:www\.)?(?:google\.[^/]+|maps\.app\.goo\.gl)$/i.test(url.hostname)) return undefined;
    if (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps/')) return undefined;
    url.hash = '';
    return url;
  } catch {
    return undefined;
  }
}

function isGoogleMapsUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      (/(^|\.)google\.[a-z.]+$/i.test(url.hostname) ||
        url.hostname === 'maps.app.goo.gl' ||
        (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps/')))
    );
  } catch {
    return false;
  }
}

async function readLimitedBody(response: Response) {
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > MAX_HTML_BYTES) throw new Error('The website page is too large to check.');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > MAX_HTML_BYTES) {
      await reader.cancel();
      throw new Error('The website page is too large to check.');
    }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  chunks.forEach((chunk) => {
    body.set(chunk, offset);
    offset += chunk.length;
  });
  return new TextDecoder().decode(body);
}

async function fetchWebsite(startUrl: URL) {
  let current = startUrl;
  for (let redirects = 0; redirects <= 4; redirects += 1) {
    await assertPublicUrl(current);
    const response = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': 'OpenSync-Hours-Checker/1.0 (+https://opensync.ca/hours-checker)',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('The website returned an invalid redirect.');
      current = new URL(location, current);
      continue;
    }
    if (!response.ok) throw new Error(`The website returned HTTP ${response.status}.`);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      throw new Error('The address did not return a web page.');
    }
    return { html: await readLimitedBody(response), url: current };
  }
  throw new Error('The website redirected too many times.');
}

type GooglePlace = {
  displayName?: { text?: string };
  formattedAddress?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  businessStatus?: 'OPERATIONAL' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY';
  regularOpeningHours?: { weekdayDescriptions?: string[]; periods?: GoogleHoursPeriod[] };
  currentOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
  timeZone?: { id?: string };
  utcOffsetMinutes?: number;
};

function websiteHost(value: string | URL | undefined) {
  if (!value) return undefined;
  try {
    const url = value instanceof URL ? value : new URL(value);
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

type GoogleLocationBias = {
  circle: { center: { latitude: number; longitude: number }; radius: number };
};

async function findGooglePlace(
  query: string,
  expectedWebsite?: URL,
  locationBias?: GoogleLocationBias,
) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) return undefined;
  let reserved: boolean;
  try {
    reserved = await reserveGooglePlacesRequest();
  } catch {
    console.error(JSON.stringify({ event: 'google_places_quota_unavailable' }));
    throw new Error('Google hours are temporarily unavailable. Please try again later.');
  }
  if (!reserved) throw new Error('Google hours lookup is paused until next month.');
  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
      'x-goog-fieldmask':
        'places.displayName,places.formattedAddress,places.websiteUri,places.googleMapsUri,places.businessStatus,places.regularOpeningHours,places.currentOpeningHours,places.timeZone,places.utcOffsetMinutes',
    },
    body: JSON.stringify({
      textQuery: query,
      pageSize: expectedWebsite ? 5 : 1,
      languageCode: 'en',
      ...(locationBias ? { locationBias } : {}),
    }),
  });
  if (!response.ok) throw new Error(`Google Places returned HTTP ${response.status}.`);
  const data = (await response.json()) as { places?: GooglePlace[] };
  const places = data.places || [];
  if (!expectedWebsite) return places[0] ?? null;

  const expectedHost = websiteHost(expectedWebsite);
  const websiteMatches = places.filter((place) => websiteHost(place.websiteUri) === expectedHost);
  // Chain locations may share a domain. Prefer the specific location page when supplied.
  const expectedPath = expectedWebsite.pathname.replace(/\/$/, '');
  const exactPage = expectedPath && websiteMatches.find((place) => {
    const url = place.websiteUri ? websiteUrl(place.websiteUri) : undefined;
    return url?.pathname.replace(/\/$/, '') === expectedPath;
  });
  if (exactPage) return exactPage;
  if (websiteMatches.length) return websiteMatches[0];

  // A listing may not publish a website. Only accept that result when Google returned one
  // unambiguous candidate; never substitute a different business's website match.
  return places.length === 1 && !places[0].websiteUri ? places[0] : null;
}

export type GoogleBusinessHoursImport = {
  name: string;
  address?: string;
  googleMapsUri?: string;
  timezone?: string;
  temporarilyClosed: boolean;
  weekly: Interval[][];
};

export async function importGoogleBusinessHours(profile: {
  name: string;
  address?: string;
  website?: string;
  search?: string;
}): Promise<GoogleBusinessHoursImport> {
  if (!process.env.GOOGLE_PLACES_API_KEY)
    throw new Error('Google hours import is not configured on this deployment.');

  // A correction is a fresh lookup, not constrained by the originally entered website.
  const override = profile.search?.trim();
  const input = override || profile.website || '';
  const mapsLink = isGoogleMapsUrl(input);
  const expectedWebsite = !mapsLink && input ? websiteUrl(input) : undefined;
  const search = mapsLink
    ? await resolveGoogleSearchQuery(input)
    : {
        query: override || [expectedWebsite?.href, profile.name, profile.address].filter(Boolean).join(' ').trim(),
        locationBias: undefined,
      };
  const place = await findGooglePlace(search.query, expectedWebsite, search.locationBias);
  if (!place)
    throw new Error('Google Business Profile not found. Check the business details and try again.');
  if (place.businessStatus === 'CLOSED_PERMANENTLY')
    throw new Error('Google Business Profile is marked permanently closed.');

  const periods = place.regularOpeningHours?.periods;
  if (!periods?.length)
    throw new Error('Google Business Profile does not have regular hours to import.');
  const weekly = weeklyFromGooglePeriods(periods);
  if (!weekly.some((day) => day.length))
    throw new Error('Google Business Profile hours could not be read.');

  return {
    name: place.displayName?.text || profile.name,
    address: place.formattedAddress,
    googleMapsUri: place.googleMapsUri,
    timezone: place.timeZone?.id,
    temporarilyClosed: place.businessStatus === 'CLOSED_TEMPORARILY',
    weekly,
  };
}

function googleSearchQuery(input: string) {
  try {
    const candidate = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(candidate);
    if (!/(^|\.)google\.[^/]+$|^maps\.app\.goo\.gl$|^goo\.gl$/i.test(url.hostname)) return input;
    const placeName = url.pathname.match(/\/maps\/place\/([^/]+)/i)?.[1];
    if (placeName) return decodeURIComponent(placeName.replace(/\+/g, ' '));
    return url.searchParams.get('q') || url.searchParams.get('query') || input;
  } catch {
    return input;
  }
}

function googleLocationBias(value: string): GoogleLocationBias | undefined {
  try {
    const url = new URL(value);
    const coordinates = url.pathname.match(/\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (!coordinates) return undefined;
    const latitude = Number(coordinates[1]);
    const longitude = Number(coordinates[2]);
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
    return { circle: { center: { latitude, longitude }, radius: 1_000 } };
  } catch {
    return undefined;
  }
}

async function resolveGoogleSearchQuery(input: string) {
  if (!isGoogleMapsUrl(input) || !/^https?:\/\//i.test(input)) {
    return { query: googleSearchQuery(input), locationBias: undefined };
  }

  let current = new URL(input);
  for (let redirects = 0; redirects <= 4; redirects += 1) {
    const query = googleSearchQuery(current.href);
    if (query !== current.href) {
      return { query, locationBias: googleLocationBias(current.href) };
    }
    if (current.hostname !== 'maps.app.goo.gl' && current.hostname !== 'goo.gl') {
      return { query, locationBias: googleLocationBias(current.href) };
    }

    const response = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { 'user-agent': 'OpenSync-Hours-Checker/1.0 (+https://opensync.ca/hours-checker)' },
    });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) {
      return { query: current.href, locationBias: undefined };
    }
    const next = new URL(location, current);
    if (!isGoogleMapsUrl(next.href))
      throw new Error('The Google Maps link redirected unexpectedly.');
    current = next;
  }
  throw new Error('The Google Maps link redirected too many times.');
}

function friendlyError(error: unknown) {
  if (error instanceof Error && error.name === 'TimeoutError')
    return 'The website took too long to respond.';
  if (error instanceof Error && error.message) return error.message;
  return 'The website could not be checked.';
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_ALIASES = ['sun|su', 'mon|mo', 'tue|tu', 'wed|we', 'thu|th', 'fri|fr', 'sat|sa'];

function isAllWeekZeroHours(lines: string[]) {
  const coveredDays = new Set<number>();
  let foundZeroHours = false;

  for (const line of lines) {
    if (!/00:00\s*[\u2013\u2014-]\s*00:00/i.test(line)) continue;
    foundZeroHours = true;
    DAY_ALIASES.forEach((aliases, index) => {
      if (new RegExp(`\\b(?:${WEEKDAYS[index]}|${aliases})\\b`, 'i').test(line)) {
        coveredDays.add(index);
      }
    });
  }

  return foundZeroHours && coveredDays.size === 7;
}

function dayIndexAtOffset(offsetMinutes = 0) {
  return new Date(Date.now() + offsetMinutes * 60_000).getUTCDay();
}

function hoursForDay(lines: string[], dayIndex: number) {
  const line = lines.find((value) => {
    const firstHoursToken = value.search(/\b(?:closed|open 24)|\d/i);
    const header = value.slice(0, firstHoursToken < 0 ? value.length : firstHoursToken);
    const mentionedDays = DAY_ALIASES.flatMap((aliases, index) =>
      new RegExp(`\\b(?:${WEEKDAYS[index]}|${aliases})\\b`, 'i').test(header) ? [index] : [],
    );
    if (mentionedDays.includes(dayIndex)) return true;
    if (!/[–—-]/.test(header) || mentionedDays.length !== 2) return false;
    const [start, end] = mentionedDays;
    return start <= end
      ? dayIndex >= start && dayIndex <= end
      : dayIndex >= start || dayIndex <= end;
  });
  if (!line) return 'Not found in the public hours';
  const colon = line.indexOf(':');
  const firstHoursToken = line.search(/\b(?:closed|open 24)|\d/i);
  const hours =
    colon >= 0
      ? line.slice(colon + 1).trim()
      : firstHoursToken >= 0
        ? line.slice(firstHoursToken).trim()
        : line;
  return hours || line;
}

function scheduleFromHours(
  lines: string[],
  source: CheckSchedule['source'],
  openNow: boolean | null,
  offsetMinutes = 0,
  temporarilyClosed = isAllWeekZeroHours(lines),
): CheckSchedule {
  const todayIndex = dayIndexAtOffset(offsetMinutes);
  const tomorrowIndex = (todayIndex + 1) % 7;
  return {
    source,
    openNow: temporarilyClosed ? false : openNow,
    temporarilyClosed,
    today: { day: WEEKDAYS[todayIndex], hours: hoursForDay(lines, todayIndex) },
    tomorrow: { day: WEEKDAYS[tomorrowIndex], hours: hoursForDay(lines, tomorrowIndex) },
  };
}

export async function checkBusinessHours(rawInput: string): Promise<BusinessHoursCheck> {
  const input = rawInput.trim().slice(0, MAX_INPUT_LENGTH);
  if (!input) throw new Error('Enter a business name or public website URL.');

  let url = websiteUrl(input);
  let page: Awaited<ReturnType<typeof fetchWebsite>> | undefined;
  let parsed: ParsedWebsiteHours | undefined;
  let websiteError: string | undefined;

  // Resolve a submitted website before searching Google. A business name from structured data
  // is a much stronger Places query than a raw domain, and the returned listing is verified by
  // matching its published website host.
  if (url) {
    try {
      page = await fetchWebsite(url);
      url = page.url;
      parsed = parseWebsiteHours(page.html);
    } catch (error) {
      websiteError = friendlyError(error);
    }
  }

  let place: GooglePlace | null | undefined;
  let googleError: string | undefined;
  try {
    if (process.env.GOOGLE_PLACES_API_KEY) {
      const search = parsed?.name
        ? { query: `${parsed.name} ${url?.hostname || ''}`.trim(), locationBias: undefined }
        : await resolveGoogleSearchQuery(input);
      place = await findGooglePlace(search.query, url, search.locationBias);
    }
  } catch (error) {
    googleError = friendlyError(error);
  }

  if (!url && place?.websiteUri) url = websiteUrl(place.websiteUri);
  if (url && !page && !websiteError) {
    try {
      page = await fetchWebsite(url);
      url = page.url;
      parsed = parseWebsiteHours(page.html);
    } catch (error) {
      websiteError = friendlyError(error);
    }
  }

  const name =
    place?.displayName?.text || parsed?.name || url?.hostname.replace(/^www\./, '') || input;
  const googleMatch = place
    ? {
        name: place.displayName?.text || name,
        address: place.formattedAddress,
        mapsUrl: place.googleMapsUri,
      }
    : undefined;
  const findings: CheckFinding[] = [];
  const googleHours = place?.currentOpeningHours || place?.regularOpeningHours;
  const temporarilyClosed =
    place?.businessStatus === 'CLOSED_TEMPORARILY' ||
    isAllWeekZeroHours(googleHours?.weekdayDescriptions || []);
  let schedule = scheduleFromHours(
    googleHours?.weekdayDescriptions || [],
    place ? 'Google Business Profile' : 'Public scan',
    place?.currentOpeningHours?.openNow ?? null,
    place?.utcOffsetMinutes,
    temporarilyClosed,
  );

  if (process.env.GOOGLE_PLACES_API_KEY) {
    findings.push(
      googleError
        ? {
            source: 'google',
            label: 'Google Business Profile',
            detail: googleError,
            status: 'Unavailable',
            tone: 'warn',
          }
        : place
          ? {
              source: 'google',
              label: 'Google Business Profile',
              detail: temporarilyClosed
                ? 'The public Google listing is marked temporarily closed'
                : googleHours?.weekdayDescriptions?.length
                  ? `${googleHours.weekdayDescriptions.length} days of live Google hours published`
                  : 'Business found on Google, but no regular hours were returned',
              status: temporarilyClosed
                ? 'Temporarily closed'
                : googleHours?.weekdayDescriptions?.length
                  ? 'Found'
                  : 'Review',
              tone:
                temporarilyClosed || !googleHours?.weekdayDescriptions?.length ? 'warn' : 'good',
            }
          : {
              source: 'google',
              label: 'Google Business Profile',
              detail: 'No matching business was found',
              status: 'Not found',
              tone: 'warn',
            },
    );
  } else {
    findings.push({
      source: 'google',
      label: 'Google Business Profile',
      detail: 'Google comparison is not configured; website results below are still live',
      status: 'Not checked',
      tone: 'neutral',
    });
  }

  if (!url) {
    findings.push({
      source: 'website',
      label: 'Business website',
      detail: 'Enter a website URL to scan its published hours',
      status: 'URL needed',
      tone: 'warn',
    });
    return { name, googleMatch, findings, schedule };
  }

  if (page && parsed) {
    if (!googleHours?.weekdayDescriptions?.length) {
      const websiteTemporarilyClosed = isAllWeekZeroHours(parsed.hours);
      schedule = scheduleFromHours(
        parsed.hours,
        'Business website',
        parsed.openNow,
        0,
        websiteTemporarilyClosed,
      );
    }
    const websiteTemporarilyClosed = isAllWeekZeroHours(parsed.hours);
    const hoursDetail = parsed.hours.length
      ? parsed.hours.slice(0, 2).join(' · ')
      : 'No opening hours were detected on the home page';
    findings.push(
      {
        source: 'website',
        label: 'Business website',
        detail: `Checked ${page.url.hostname}`,
        status: 'Reached',
        tone: 'good',
      },
      {
        source: 'hours',
        label: 'Published website hours',
        detail: hoursDetail,
        status: websiteTemporarilyClosed
          ? 'Temporarily closed'
          : parsed.hours.length
            ? 'Found'
            : 'Review',
        tone: websiteTemporarilyClosed || !parsed.hours.length ? 'warn' : 'good',
      },
      {
        source: 'status',
        label: 'Machine-readable hours',
        detail: parsed.hasStructuredHours
          ? 'Structured opening-hours data is available to search engines'
          : parsed.hasLiveStatus
            ? 'A live open/closed status was detected'
            : 'No structured hours or live status was detected',
        status: parsed.hasStructuredHours || parsed.hasLiveStatus ? 'Found' : 'Missing',
        tone: parsed.hasStructuredHours || parsed.hasLiveStatus ? 'good' : 'neutral',
      },
    );
    return { name, checkedUrl: page.url.href, googleMatch, findings, schedule };
  }

  findings.push({
    source: 'website',
    label: 'Business website',
    detail: websiteError || 'The business website could not be checked.',
    status: 'Unavailable',
    tone: 'warn',
  });
  return { name, checkedUrl: url.href, googleMatch, findings, schedule };
}
