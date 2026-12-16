import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createOpenSyncMcpServer } from '../src/lib/chatgpt-app';

describe('OpenSync ChatGPT app', () => {
  it('offers anonymous validated previews with the interactive widget', async () => {
    const server = createOpenSyncMcpServer();
    const client = new Client({ name: 'test', version: '1' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const tools = await client.listTools();
    expect(tools.tools.map((tool) => tool.name)).toContain('preview_hours_widget');
    expect(tools.tools.map((tool) => tool.name)).toContain('publish_hours_widget');
    const publish = tools.tools.find((tool) => tool.name === 'publish_hours_widget');
    expect(publish?._meta?.securitySchemes).toEqual([
      { type: 'oauth2', scopes: ['openid', 'email', 'hours:read', 'hours:write'] },
    ]);
    expect(publish?.inputSchema).toMatchObject({
      properties: { confirmPublish: { const: true } },
      required: expect.arrayContaining(['confirmPublish', 'idempotencyKey']),
    });
    const result = await client.callTool({
      name: 'preview_hours_widget',
      arguments: {
        name: 'Night Owl Café',
        timezone: 'America/Toronto',
        accent: '#123456',
        weekly: [{ day: 'Saturday', intervals: [{ open: '18:00', close: '02:00' }] }],
      },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      schedule: {
        name: 'Night Owl Café',
        timezone: 'America/Toronto',
        widget: { accent: '#123456' },
      },
    });
    const resources = await client.listResources();
    expect(resources.resources[0].mimeType).toBe('text/html;profile=mcp-app');
    await Promise.all([client.close(), server.close()]);
  });

  it('rejects overlapping hours through the existing schedule validator', async () => {
    const server = createOpenSyncMcpServer();
    const client = new Client({ name: 'test', version: '1' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const result = await client.callTool({
      name: 'preview_hours_widget',
      arguments: {
        weekly: [
          {
            day: 'Monday',
            intervals: [
              { open: '09:00', close: '17:00' },
              { open: '16:00', close: '18:00' },
            ],
          },
        ],
      },
    });
    expect(result.isError).toBe(true);
    await Promise.all([client.close(), server.close()]);
  });

  it('returns an OAuth challenge instead of exposing account data anonymously', async () => {
    const server = createOpenSyncMcpServer();
    const client = new Client({ name: 'test', version: '1' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const result = await client.callTool({ name: 'list_my_locations', arguments: {} });
    expect(result.isError).toBe(true);
    expect(result._meta).toMatchObject({
      'mcp/www_authenticate': [expect.stringContaining('/.well-known/oauth-protected-resource')],
    });
    await Promise.all([client.close(), server.close()]);
  });
});
