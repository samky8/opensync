import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  assertGoogle,
  businessManageScope,
  changeGoogleConnection,
  validState,
  tokenExchange,
  redirectUri,
  encrypt,
} from '@/lib/google';
import { locationAccess, appUrl, planFor } from '@/lib/server';
import { connections } from '@/db/schema';
import { z } from 'zod';

const oauthState = z.object({
  state: z.string(),
  id: z.uuid(),
  userId: z.string(),
  verifier: z.string(),
});

export async function GET(req: Request) {
  const jar = await cookies();
  const destination = new URL('/dashboard?tab=integrations#google-connection', appUrl());
  let error = 'Google authorization failed. Please try connecting again.';
  try {
    assertGoogle();
    const saved = jar.get('google_oauth')?.value;
    const state = oauthState.parse(saved ? JSON.parse(saved) : null);
    const url = new URL(req.url);
    if (!validState(url.searchParams.get('state'), state.state))
      throw new Error('Invalid OAuth state');
    const { user, location } = await locationAccess(state.id, true);
    if (user.id !== state.userId) throw new Error('Invalid OAuth session');
    destination.searchParams.set('location', state.id);
    const code = url.searchParams.get('code');
    if (!code) {
      if (url.searchParams.get('error') === 'access_denied')
        error = 'Google authorization was cancelled.';
      throw new Error('Missing OAuth code');
    }
    if ((await planFor(location.organizationId)) === 'free') {
      error = 'Google synchronization requires Pro.';
      throw new Error('Google plan changed');
    }
    const token = await tokenExchange({
      grant_type: 'authorization_code',
      code,
      code_verifier: state.verifier,
      redirect_uri: redirectUri(),
    });
    if (!token.refresh_token || !token.scope?.split(/\s+/).includes(businessManageScope)) {
      error = 'Allow OpenSync to manage your Business Profile when reconnecting.';
      throw new Error('Missing Google authorization');
    }
    const encryptedTokens = encrypt({
      access_token: token.access_token,
      refresh_token: token.refresh_token,
      expires_at: Date.now() + token.expires_in * 1000,
    });
    await changeGoogleConnection(state.id, async (tx) => {
      await tx
        .insert(connections)
        .values({ locationId: state.id, encryptedTokens })
        .onConflictDoUpdate({
          target: connections.locationId,
          set: {
            encryptedTokens,
            status: 'select_location',
            remoteId: null,
            updatedAt: new Date(),
          },
        });
    });
  } catch {
    destination.searchParams.set('error', error);
  }
  const response = NextResponse.redirect(destination);
  response.cookies.set('google_oauth', '', { path: '/api/google', maxAge: 0 });
  return response;
}
