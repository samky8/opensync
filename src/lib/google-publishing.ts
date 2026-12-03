import 'server-only';
import { db } from '@/db';
import * as t from '@/db/schema';
import { eq, sql } from 'drizzle-orm';
import {
  googleAccess,
  googleFetch,
  businessInformationUrl,
  googleHoursUpdate,
  googleLocationName,
  GoogleError,
} from '@/lib/google';
import { planFor } from '@/lib/server';
import { retryDelay } from '@/lib/domain';
import { queueNotification } from '@/lib/notification-system';

export async function processGoogleJob(jobId?: string) {
  // Lock the location before changing a job, matching publication and connection changes.
  // A crashed worker rolls back for retry.
  return db().transaction(async (tx) => {
    const rows = await tx.execute(
      sql`select j.id, j.location_id from jobs j
          join locations l on l.id = j.location_id
          where j.destination = 'google' and j.status in ('queued','retry') and j.next_attempt <= now()
            ${jobId ? sql`and j.id = ${jobId}` : sql``}
          order by j.created_at, j.id limit 1 for update of l skip locked`,
    );
    if (!rows[0]) return false;
    const id = String(rows[0].id),
      locationId = String(rows[0].location_id);
    const [job] = await tx.select().from(t.jobs).where(eq(t.jobs.id, id));
    if (!job || !['queued', 'retry'].includes(job.status)) return false;
    const [loc] = await tx.select().from(t.locations).where(eq(t.locations.id, locationId));
    const [rev] = await tx.select().from(t.revisions).where(eq(t.revisions.id, job.revisionId));
    if (rev.version !== loc.publishedVersion) {
      await tx.update(t.jobs).set({ status: 'superseded' }).where(eq(t.jobs.id, id));
      return true;
    }
    const attempts = job.attempts + 1;
    try {
      if ((await planFor(loc.organizationId, tx)) === 'free')
        throw new GoogleError(403, 'Google publishing requires a Pro or Business plan.');
      const { connection, token } = await googleAccess(locationId, tx);
      if (
        !connection.remoteId ||
        !googleLocationName.test(connection.remoteId) ||
        connection.status !== 'connected'
      )
        throw new GoogleError(401);
      await googleFetch(
        `${businessInformationUrl}/${connection.remoteId}?updateMask=regularHours,specialHours`,
        token,
        { method: 'PATCH', body: JSON.stringify(googleHoursUpdate(rev.snapshot)) },
      );
      await tx
        .update(t.jobs)
        .set({ status: 'accepted', attempts, lastAttempt: new Date(), error: null })
        .where(eq(t.jobs.id, id));
      await tx.insert(t.activity).values({
        locationId,
        message: `Google accepted revision ${rev.version}. Public visibility is not confirmed; announcements remain website-only.`,
      });
    } catch (e) {
      const transient = !(e instanceof GoogleError) || e.status === 429 || e.status >= 500;
      const retry = transient && attempts < 6;
      const message =
        e instanceof GoogleError
          ? e.message
          : 'Google request could not complete. Retry or reconnect.';
      await tx
        .update(t.jobs)
        .set({
          status: retry ? 'retry' : 'failed',
          attempts,
          lastAttempt: new Date(),
          nextAttempt: new Date(Date.now() + retryDelay(attempts) * 1000),
          error: message,
        })
        .where(eq(t.jobs.id, id));
      if (!retry)
        await queueNotification(tx, {
          organizationId: loc.organizationId,
          locationId,
          kind: 'publishing_issue',
          dedupeKey: `job:${id}`,
          message: `Google sync needs attention: ${message}`,
          subject: 'OpenSync publishing needs attention',
          body: `An update could not be published to Google. ${message}\n\nOpen Activity in OpenSync to review the failed update.`,
        });
      if (e instanceof GoogleError && e.status === 401)
        await tx
          .update(t.connections)
          .set({ status: 'reconnect' })
          .where(eq(t.connections.locationId, locationId));
    }
    return true;
  });
}
