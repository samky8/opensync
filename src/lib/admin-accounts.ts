import 'server-only';
import { desc, eq, inArray, and, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import * as t from '@/db/schema';
import { requireOpenSyncAdmin } from './admin-access';
import { accountEntitlementsFor } from './server';

export async function listAdminAccounts(query: string, cursor: string) {
  await requireOpenSyncAdmin();
  const pageSize = 25;
  const search = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
  const after = z.uuid().safeParse(cursor);
  const rows = await db().execute<{
    id: string;
    email: string | null;
    createdAt: string | null;
  }>(sql`
    select u.id, u.email, u.created_at as "createdAt"
    from auth.users u
    where ${after.success ? sql`u.id > ${after.data}::uuid` : sql`true`}
      and ${
        query
          ? sql`(
        u.email ilike ${search}
        or ${z.uuid().safeParse(query).success ? sql`u.id = ${query}::uuid` : sql`false`}
        or exists (
          select 1 from ${t.accountBilling} b
          where b.account_id = u.id and b.customer_id = ${query}
        )
        or exists (
          select 1 from ${t.memberships} m
          join ${t.organizations} o on o.id = m.organization_id
          where m.user_id = u.id and (
            o.name ilike ${search}
            or exists (
              select 1 from ${t.locations} l
              where l.organization_id = o.id and l.draft->>'name' ilike ${search}
            )
          )
        )
      )`
          : sql`true`
      }
    order by u.id
    limit ${pageSize + 1}
  `);
  return {
    accounts: rows.slice(0, pageSize),
    next: rows.length > pageSize ? rows[pageSize - 1].id : null,
  };
}

export async function getAdminAccount(id: string) {
  await requireOpenSyncAdmin();
  if (!z.uuid().safeParse(id).success) return null;

  const database = db();
  const [account] = await database.execute<{
    id: string;
    email: string | null;
    createdAt: string | null;
    confirmedAt: string | null;
  }>(sql`
    select id, email, created_at as "createdAt", email_confirmed_at as "confirmedAt"
    from auth.users where id = ${id}::uuid
  `);
  if (!account) return null;

  const [entitlements, [billing], workspaces] = await Promise.all([
    accountEntitlementsFor(id),
    database
      .select({ status: t.accountBilling.status, customerId: t.accountBilling.customerId })
      .from(t.accountBilling)
      .where(eq(t.accountBilling.accountId, id)),
    database
      .select({ id: t.organizations.id, name: t.organizations.name, role: t.memberships.role })
      .from(t.memberships)
      .innerJoin(t.organizations, eq(t.memberships.organizationId, t.organizations.id))
      .where(eq(t.memberships.userId, id))
      .orderBy(t.organizations.name, t.organizations.id),
  ]);

  const locations = workspaces.length
    ? await database
        .select({
          id: t.locations.id,
          workspaceId: t.locations.organizationId,
          name: sql<string | null>`${t.locations.draft}->>'name'`,
          publishedVersion: t.locations.publishedVersion,
          googleStatus: t.connections.status,
          googleListing: t.connections.remoteId,
          googleUpdatedAt: t.connections.updatedAt,
        })
        .from(t.locations)
        .leftJoin(t.connections, eq(t.connections.locationId, t.locations.id))
        .where(
          inArray(
            t.locations.organizationId,
            workspaces.map(({ id }) => id),
          ),
        )
        .orderBy(t.locations.createdAt, t.locations.id)
    : [];

  const locationIds = locations.map(({ id }) => id);
  const [social, activity, deliveryFailures, socialFailures] = locationIds.length
    ? await Promise.all([
        database
          .select({
            id: t.socialAccounts.id,
            locationId: t.socialAccounts.locationId,
            name: t.socialAccounts.name,
            instagramId: t.socialAccounts.instagramId,
            instagramName: t.socialAccounts.instagramName,
            updatedAt: t.socialAccounts.updatedAt,
          })
          .from(t.socialAccounts)
          .where(inArray(t.socialAccounts.locationId, locationIds))
          .orderBy(t.socialAccounts.name, t.socialAccounts.id),
        database
          .select({
            id: t.activity.id,
            locationId: t.activity.locationId,
            message: t.activity.message,
            at: t.activity.createdAt,
          })
          .from(t.activity)
          .where(inArray(t.activity.locationId, locationIds))
          .orderBy(desc(t.activity.createdAt), desc(t.activity.id))
          .limit(10),
        database
          .select({
            id: t.jobs.id,
            locationId: t.jobs.locationId,
            platform: t.jobs.destination,
            status: t.jobs.status,
            at: sql<Date>`coalesce(${t.jobs.lastAttempt}, ${t.jobs.createdAt})`.mapWith(
              t.jobs.createdAt,
            ),
          })
          .from(t.jobs)
          .where(
            and(
              inArray(t.jobs.locationId, locationIds),
              inArray(t.jobs.status, ['failed', 'retry']),
            ),
          )
          .orderBy(sql`coalesce(${t.jobs.lastAttempt}, ${t.jobs.createdAt}) desc`, desc(t.jobs.id))
          .limit(10),
        database
          .select({
            id: t.socialPublications.id,
            locationId: t.socialPublications.locationId,
            platform: t.socialPublications.platform,
            status: t.socialPublications.status,
            at: t.socialPublications.updatedAt,
          })
          .from(t.socialPublications)
          .where(
            and(
              inArray(t.socialPublications.locationId, locationIds),
              inArray(t.socialPublications.status, ['failed', 'unknown']),
            ),
          )
          .orderBy(desc(t.socialPublications.updatedAt), desc(t.socialPublications.id))
          .limit(10),
      ])
    : [[], [], [], []];

  return {
    account,
    billing,
    entitlements,
    workspaces,
    locations,
    social,
    activity,
    failures: [...deliveryFailures, ...socialFailures]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, 10),
  };
}
