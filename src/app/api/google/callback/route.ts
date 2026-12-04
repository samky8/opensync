import { NextResponse } from 'next/server';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '@/db';
import {
  assertGoogle,
  businessManageScope,
  changeGoogleConnection,
  googleOAuthStateHash,
  googleOAuthVerifier,
  GoogleTokenError,
  tokenExchange,
  redirectUri,
  encrypt,
} from '@/lib/google';
import { locationAccess, appUrl, planFor } from '@/lib/server';
import { connections, socialOauth } from '@/db/schema';
import { requireUser } from '@/lib/supabase';

export async function GET(req: Request) {
  const destination = new URL('/dashboard?tab=integrations#google-connection', appUrl());
  let step = 'configuration';
  let error = 'Google authorization is unavailable. Try again from Connections.';
  try {
    assertGoogle();
    const url = new URL(req.url);
    const state = url.searchParams.get('state');
    step = 'session';
    error = 'Sign in to OpenSync again, then reconnect Google from Connections.';
    const user = await requireUser();
    step = 'state';
    error =
      'This Google connection attempt expired or was already used. Start again from Connections.';
    if (!state || !/^[a-f0-9]{64}$/.test(state)) throw new Error('Invalid OAuth state');
    const [pending] = await db()
      .delete(socialOauth)
      .where(
        and(
          eq(socialOauth.stateHash, googleOAuthStateHash(state)),
          eq(socialOauth.userId, user.id),
          gt(socialOauth.expiresAt, new Date()),
        ),
      )
      .returning({ locationId: socialOauth.locationId });
    if (!pending) throw new Error('No pending Google authorization');
    destination.searchParams.set('location', pending.locationId);
    step = 'workspace';
    error = 'You no longer have permission to connect Google for this workspace.';
    const { location } = await locationAccess(pending.locationId, true);
    const code = url.searchParams.get('code');
    if (!code) {
      step = 'consent';
      error =
        url.searchParams.get('error') === 'access_denied'
          ? 'Google authorization was cancelled.'
          : 'Google did not return an authorization code. Reconnect from Connections.';
      throw new Error('Missing OAuth code');
    }
    if ((await planFor(location.organizationId)) === 'free') {
      error = 'Google synchronization requires Pro.';
      throw new Error('Google plan changed');
    }
    step = 'token';
    error = 'Google could not finish authorizing OpenSync. Try connecting again from Connections.';
    const token = await tokenExchange({
      grant_type: 'authorization_code',
      code,
      code_verifier: googleOAuthVerifier(state),
      redirect_uri: redirectUri(),
    });
    if (!token.refresh_token || !token.scope?.split(/\s+/).includes(businessManageScope)) {
      error = 'Allow OpenSync to manage your Business Profile when reconnecting.';
      throw new Error('Missing Google authorization');
    }
    step = 'storage';
    error = 'OpenSync could not save the Google connection. Try connecting again from Connections.';
    const encryptedTokens = encrypt({
      access_token: token.access_token,
      refresh_token: token.refresh_token,
      expires_at: Date.now() + token.expires_in * 1000,
    });
    await changeGoogleConnection(pending.locationId, async (tx) => {
      await tx
        .insert(connections)
        .values({ locationId: pending.locationId, encryptedTokens })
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
  } catch (failure) {
    const tokenFailure = failure instanceof GoogleTokenError ? failure : undefined;
    if (
      tokenFailure?.status === 403 &&
      ['invalid_client', 'unauthorized_client', 'deleted_client'].includes(
        tokenFailure.providerCode,
      )
    ) {
      error = tokenFailure.message;
    } else if (tokenFailure?.detail) {
      error =
        'Google could not verify this authorization request. Start a fresh attempt from OpenSync Connections.';
    } else if (tokenFailure?.providerCode === 'invalid_grant') {
      error =
        'Google did not accept this authorization code. Start a fresh attempt from OpenSync Connections.';
    }
    console.warn(
      JSON.stringify({
        event: 'google_oauth_incomplete',
        step,
        providerStatus: tokenFailure?.httpStatus,
        providerCode: tokenFailure?.providerCode,
        detail: tokenFailure?.detail,
      }),
    );
    destination.searchParams.set('error', error);
  }
  const response = NextResponse.redirect(destination);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
