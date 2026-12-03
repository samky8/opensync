import { cookies } from 'next/headers';
import { createHash, randomBytes } from 'node:crypto';
import { assertGoogle, businessManageScope, redirectUri } from '@/lib/google';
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
    const verifier = randomBytes(32).toString('base64url');
    await rateLimit(`google-connect:${user.id}`, 10);
    (await cookies()).set(
      'google_oauth',
      JSON.stringify({ state, id, userId: user.id, verifier }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/google',
        maxAge: 600,
      },
    );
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
    return Response.json({ url: url.toString() });
  } catch (e) {
    return apiError(e);
  }
}
