import { z } from 'zod';
import {
  businessInformationUrl,
  changeGoogleConnection,
  googleAccess,
  googleFetch,
  googleLocationName,
} from '@/lib/google';
import { apiError, checkOrigin, locationAccess, planFor, rateLimit } from '@/lib/server';
import { connections } from '@/db/schema';
import { and, eq } from 'drizzle-orm';
import type { GoogleListing } from '@/lib/google-listing';
const privateResponse = { headers: { 'Cache-Control': 'private, no-store' } };
const readMask = 'name,title,storeCode,storefrontAddress';
const remoteName = z.string().regex(googleLocationName, 'Invalid Google location');
async function discovery(token: string) {
  const locations = new Map<string, GoogleListing>();
  let page = '';
  do {
    const query = new URLSearchParams({ readMask, pageSize: '100' });
    if (page) query.set('pageToken', page);
    const result: { locations?: GoogleListing[]; nextPageToken?: string } = await googleFetch(
      `${businessInformationUrl}/accounts/-/locations?${query}`,
      token,
    );
    for (const location of result.locations ?? []) {
      if (googleLocationName.test(location.name)) locations.set(location.name, location);
    }
    page = result.nextPageToken || '';
  } while (page);
  return [...locations.values()];
}
export async function GET(req: Request) {
  try {
    const query = new URL(req.url).searchParams;
    const id = z.uuid().parse(query.get('id'));
    const remoteId = remoteName.nullable().parse(query.get('remoteId'));
    const { location, user } = await locationAccess(id, !remoteId);
    if ((await planFor(location.organizationId)) === 'free') throw new Error('Google requires Pro');
    await rateLimit(`google-locations:${user.id}`, 12);
    const { connection, token } = await googleAccess(id);
    if (remoteId) {
      if (connection.status !== 'connected' || connection.remoteId !== remoteId)
        throw new Error('Google location changed. Refresh your connections and try again.');
      const listing: GoogleListing = await googleFetch(
        `${businessInformationUrl}/${remoteId}?readMask=${readMask},regularHours,specialHours`,
        token,
      );
      if (listing.name !== remoteId) throw new Error('Google location not found');
      return Response.json({ listing }, privateResponse);
    }
    return Response.json({ locations: await discovery(token) }, privateResponse);
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const body = await req.json();
    const id = z.uuid().parse(body.id);
    const remoteId = remoteName.parse(body.remoteId);
    const { location, user } = await locationAccess(id, true);
    if ((await planFor(location.organizationId)) === 'free') throw new Error('Google requires Pro');
    await rateLimit(`google-locations:${user.id}`, 12);
    const { connection, token } = await googleAccess(id);
    const selected: Pick<GoogleListing, 'name'> = await googleFetch(
      `${businessInformationUrl}/${remoteId}?readMask=name`,
      token,
    );
    if (selected.name !== remoteId) throw new Error('Google location not found');
    await changeGoogleConnection(id, async (tx) => {
      const [current] = await tx
        .select()
        .from(connections)
        .where(
          and(
            eq(connections.locationId, id),
            eq(connections.encryptedTokens, connection.encryptedTokens),
          ),
        );
      if (
        !current ||
        current.remoteId !== connection.remoteId ||
        current.status !== connection.status
      )
        throw new Error('Google connection changed. Load locations and try again.');
      if (current.remoteId === remoteId && current.status === 'connected') return false;
      await tx
        .update(connections)
        .set({ remoteId, status: 'connected', updatedAt: new Date() })
        .where(eq(connections.locationId, id));
      return true;
    });
    return Response.json({ selected: remoteId }, privateResponse);
  } catch (e) {
    return apiError(e);
  }
}
