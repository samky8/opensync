import { createHash, randomBytes } from 'node:crypto';
import { db } from '@/db';
import { socialOauth } from '@/db/schema';
import {
  assertGoogle,
  businessManageScope,
  googleOAuthStateHash,
  googleOAuthVerifier,
  redirectUri,
} from '@/lib/google';
import { apiError, checkOrigin, locationAccess, planFor, rateLimit } from '@/lib/server';
import { z } from 'zod';
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    assertGoogle();
    const { id } = await req.json();
    const { location, user } = await locationAccess(z.uuid().parse(id), true);
    if ((await planFor(location.organizationId)) === 'free')
      throw new Error('Google synchronization requires Pro');
    const state = randomBytes(32).toString('hex');
    const verifier = googleOAuthVerifier(state);
    await rateLimit(`google-connect:${user.id}`, 10);
    await db()
      .insert(socialOauth)
      .values({
        stateHash: googleOAuthStateHash(state),
        locationId: location.id,
        userId: user.id,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: redirectUri(),
      response_type: 'code',
      scope: businessManageScope,
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    return Response.json(
      { url: url.toString() },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    return apiError(e);
  }
}
