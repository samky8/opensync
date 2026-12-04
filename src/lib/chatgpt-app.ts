import 'server-only';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { headers } from 'next/headers';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { dashboardData, detail, appUrl } from '@/lib/server';
import { defaultSchedule, days, scheduleSchema, type Schedule } from '@/lib/domain';
import { POST as manage } from '@/app/api/manage/route';

export const chatgptWidgetUri = 'ui://opensync/hours-widget.html';
export const chatgptScopes = ['openid', 'email', 'hours:read', 'hours:write'];

const intervalInput = z.object({
  open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const weeklyInput = z.object({
  day: z.enum(days as [string, ...string[]]),
  intervals: z.array(intervalInput).max(8),
});
const exceptionInput = z.object({
  id: z.string().min(1),
  start: z.iso.date(),
  end: z.iso.date(),
  label: z.string().max(120),
  intervals: z.array(intervalInput).max(8),
});
const previewInput = z.object({
  schedule: scheduleSchema
    .optional()
    .describe('A previously returned OpenSync schedule to preview.'),
  name: z.string().trim().min(1).max(100).optional(),
  timezone: z.string().optional(),
  weekly: z.array(weeklyInput).max(7).optional(),
  exceptions: z.array(exceptionInput).max(100).optional(),
  accent: z
    .string()
    .regex(/^#[a-fA-F0-9]{6}$/)
    .optional(),
  theme: z.enum(['light', 'dark']).optional(),
  timeFormat: z.enum(['auto', '12', '24']).optional(),
});

const oauthSecurity = [{ type: 'oauth2' as const, scopes: chatgptScopes }];

function previewSchedule(input: z.infer<typeof previewInput>) {
  if (input.schedule) return scheduleSchema.parse(input.schedule);
  const schedule = defaultSchedule(input.name, input.timezone);
  if (input.weekly) {
    for (const entry of input.weekly) schedule.weekly[days.indexOf(entry.day)] = entry.intervals;
  }
  if (input.exceptions) schedule.exceptions = input.exceptions;
  if (input.accent) schedule.widget.accent = input.accent;
  if (input.theme) schedule.widget.theme = input.theme;
  if (input.timeFormat) schedule.widget.timeFormat = input.timeFormat;
  return scheduleSchema.parse(schedule);
}

function widgetResult(schedule: Schedule, message: string, extra: Record<string, unknown> = {}) {
  return {
    content: [{ type: 'text' as const, text: message }],
    structuredContent: { schedule, ...extra },
  };
}

function authChallenge(message = 'Connect your OpenSync account to continue.') {
  const metadata = `${appUrl()}/.well-known/oauth-protected-resource`;
  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
    _meta: {
      'mcp/www_authenticate': [
        `Bearer resource_metadata="${metadata}" scope="hours:read hours:write"`,
      ],
    },
  };
}

async function authenticated<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'OpenSync request failed';
    if (/sign in|supabase setup|required token/i.test(message)) return authChallenge();
    return { isError: true, content: [{ type: 'text' as const, text: message }] };
  }
}

async function manageRequest(body: Record<string, unknown>) {
  const authorization = (await headers()).get('authorization');
  if (!authorization) throw new Error('Please sign in');
  const response = await manage(
    new Request(`${appUrl()}/api/manage`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'OpenSync request failed');
  return result;
}

export function createOpenSyncMcpServer() {
  const server = new McpServer({ name: 'opensync-hours', version: '0.1.0' });
  const widgetHtml = readFileSync(
    join(process.cwd(), 'public', 'chatgpt-hours-widget.html'),
    'utf8',
  );

  registerAppResource(server, 'OpenSync hours widget', chatgptWidgetUri, {}, async () => ({
    contents: [
      {
        uri: chatgptWidgetUri,
        mimeType: RESOURCE_MIME_TYPE,
        text: widgetHtml,
        _meta: {
          ui: {
            domain: appUrl(),
            prefersBorder: true,
            csp: { connectDomains: [appUrl()], resourceDomains: [appUrl()] },
          },
          'openai/widgetDescription': 'An interactive OpenSync business-hours preview.',
          'openai/widgetPrefersBorder': true,
          'openai/widgetDomain': appUrl(),
        },
      },
    ],
  }));

  registerAppTool(
    server,
    'preview_hours_widget',
    {
      title: 'Preview business hours widget',
      description:
        'Validate business hours and render an anonymous interactive preview. No account is required.',
      inputSchema: previewInput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: chatgptWidgetUri }, securitySchemes: [{ type: 'noauth' }] },
    },
    async (input: z.infer<typeof previewInput>) => {
      const schedule = previewSchedule(input);
      return widgetResult(schedule, `Previewed the validated hours widget for ${schedule.name}.`);
    },
  );

  registerAppTool(
    server,
    'list_my_locations',
    {
      title: 'List my OpenSync locations',
      description:
        'List locations the connected OpenSync account can access, including draft and published versions.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { securitySchemes: oauthSecurity },
    },
    async () =>
      authenticated(async () => {
        const data = await dashboardData();
        return {
          content: [
            { type: 'text' as const, text: `Found ${data.locations.length} OpenSync location(s).` },
          ],
          structuredContent: {
            locations: data.locations.map(({ id, draft, draftVersion, publishedVersion }) => ({
              id,
              name: draft.name,
              timezone: draft.timezone,
              draftVersion,
              publishedVersion,
            })),
          },
        };
      }),
  );

  registerAppTool(
    server,
    'get_hours_widget',
    {
      title: 'Get a saved hours widget',
      description:
        'Read a location draft and its currently published widget for the connected account.',
      inputSchema: z.object({ locationId: z.uuid() }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: chatgptWidgetUri }, securitySchemes: oauthSecurity },
    },
    async ({ locationId }: { locationId: string }) =>
      authenticated(async () => {
        const data = await detail(locationId);
        return widgetResult(data.location.draft, `Loaded ${data.location.draft.name}.`, {
          locationId,
          draftVersion: data.location.draftVersion,
          publishedVersion: data.location.publishedVersion,
          published: data.published,
        });
      }),
  );

  registerAppTool(
    server,
    'create_hours_widget',
    {
      title: 'Create an OpenSync hours widget draft',
      description:
        'Create a location for the connected account and save a validated widget draft. This does not publish it.',
      inputSchema: z.object({ schedule: scheduleSchema }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: chatgptWidgetUri }, securitySchemes: oauthSecurity },
    },
    async ({ schedule }: { schedule: Schedule }) =>
      authenticated(async () => {
        const validated = scheduleSchema.parse(schedule);
        const created = await manageRequest({
          op: 'create',
          name: validated.name,
          timezone: validated.timezone,
        });
        const saved = await manageRequest({
          op: 'save',
          id: created.location.id,
          draft: validated,
          version: created.location.draftVersion,
        });
        return widgetResult(
          validated,
          `Created an unpublished draft for ${validated.name}. Review it before publishing.`,
          {
            locationId: saved.location.id,
            draftVersion: saved.location.draftVersion,
            publishedVersion: saved.location.publishedVersion,
          },
        );
      }),
  );

  registerAppTool(
    server,
    'save_hours_widget',
    {
      title: 'Save hours widget changes',
      description:
        'Save validated changes to an existing OpenSync draft using optimistic version checks. This does not publish.',
      inputSchema: z.object({
        locationId: z.uuid(),
        expectedDraftVersion: z.number().int().positive(),
        schedule: scheduleSchema,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: chatgptWidgetUri }, securitySchemes: oauthSecurity },
    },
    async ({
      locationId,
      expectedDraftVersion,
      schedule,
    }: {
      locationId: string;
      expectedDraftVersion: number;
      schedule: Schedule;
    }) =>
      authenticated(async () => {
        const validated = scheduleSchema.parse(schedule);
        const saved = await manageRequest({
          op: 'save',
          id: locationId,
          draft: validated,
          version: expectedDraftVersion,
        });
        return widgetResult(validated, `Saved changes to ${validated.name} as a draft.`, {
          locationId,
          draftVersion: saved.location.draftVersion,
          publishedVersion: saved.location.publishedVersion,
        });
      }),
  );

  registerAppTool(
    server,
    'publish_hours_widget',
    {
      title: 'Publish hours widget',
      description:
        'Publish the reviewed draft to the existing public widget URL. Requires explicit confirmation and an idempotency key.',
      inputSchema: z.object({
        locationId: z.uuid(),
        expectedDraftVersion: z.number().int().positive(),
        expectedPublishedVersion: z.number().int().nonnegative(),
        idempotencyKey: z.uuid(),
        confirmPublish: z
          .literal(true)
          .describe('Must be true only after the user explicitly confirms publication.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      _meta: { securitySchemes: oauthSecurity },
    },
    async ({
      locationId,
      expectedDraftVersion,
      expectedPublishedVersion,
      idempotencyKey,
    }: {
      locationId: string;
      expectedDraftVersion: number;
      expectedPublishedVersion: number;
      idempotencyKey: string;
    }) =>
      authenticated(async () => {
        const result = await manageRequest({
          op: 'publish',
          id: locationId,
          version: expectedDraftVersion,
          publishedVersion: expectedPublishedVersion,
          key: idempotencyKey,
          scope: 'all',
          google: false,
        });
        const base = appUrl();
        return {
          content: [
            {
              type: 'text' as const,
              text: 'Published the reviewed widget. The existing embed code will update automatically.',
            },
          ],
          structuredContent: {
            locationId,
            publishedVersion: result.revision.version,
            publicUrl: `${base}/embed/${locationId}?type=hours`,
            embedCode: `<div data-opensync="${locationId}" data-type="hours"></div>\n<script src="${base}/embed.js" defer></script>`,
          },
        };
      }),
  );

  return server;
}
