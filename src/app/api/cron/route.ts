import { db } from '@/db';
import * as t from '@/db/schema';
import { and, eq, isNotNull, lte, sql } from 'drizzle-orm';
import { assertGoogle, validState } from '@/lib/google';
import { processGoogleJob } from '@/lib/google-publishing';
import { runNotificationChecks, sendOneNotificationEmail } from '@/lib/notification-system';
export const maxDuration = 60;
export async function GET(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    !validState(req.headers.get('authorization'), `Bearer ${process.env.CRON_SECRET}`)
  )
    return new Response('Unauthorized', { status: 401 });
  if (new URL(req.url).searchParams.get('notifications') === '1') {
    const notifications = await runNotificationChecks();
    let emailAttempts = 0;
    for (let batch = 0; batch < 3; batch++) {
      const attempted = await Promise.all(
        Array.from({ length: 5 }, () => sendOneNotificationEmail()),
      );
      emailAttempts += attempted.filter(Boolean).length;
      if (!attempted.every(Boolean)) break;
    }
    const now = new Date();
    const database = db();
    await database.transaction(async (tx) => {
      // Remove legacy plaintext email keys and expired rate-limit buckets.
      await tx.execute(sql`
        delete from rate_limits
        where key like 'auth:%' or bucket < now() - interval '1 day'
      `);
      await tx.delete(t.socialOauth).where(lte(t.socialOauth.expiresAt, now));
      await tx
        .update(t.socialPublications)
        .set({ image: null })
        .where(
          and(isNotNull(t.socialPublications.image), lte(t.socialPublications.mediaExpiresAt, now)),
        );
    });
    return Response.json({ notifications, emailAttempts });
  }
  try {
    assertGoogle();
  } catch {
    return Response.json({ processed: 0, status: 'disabled' });
  }
  let processed = 0;
  // Reserve time for one full provider request before starting another job.
  const stopStartingAt = Date.now() + 15000;
  while (processed < 10 && Date.now() < stopStartingAt && (await processGoogleJob())) processed++;
  return Response.json({ processed });
}
