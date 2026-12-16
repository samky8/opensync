import { appUrl } from '@/lib/server';
import { chatgptScopes } from '@/lib/chatgpt-app';

export const dynamic = 'force-dynamic';

export async function GET() {
  const resource = `${appUrl()}/mcp`;
  const authorizationServer = process.env.CHATGPT_AUTHORIZATION_SERVER;
  return Response.json(
    {
      resource,
      authorization_servers: authorizationServer ? [authorizationServer] : [],
      scopes_supported: chatgptScopes,
      resource_documentation: `${appUrl()}/help`,
      resource_policy_uri: `${appUrl()}/privacy`,
      resource_tos_uri: `${appUrl()}/terms`,
    },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  );
}
