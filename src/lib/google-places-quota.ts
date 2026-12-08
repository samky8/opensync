import 'server-only';

import { sql } from 'drizzle-orm';
import { db } from '@/db';

export const GOOGLE_PLACES_MONTHLY_LIMIT = 950;

/** Reserve a request before sending it, even if Google later returns an error. */
export async function reserveGooglePlacesRequest() {
  const rows = await db().execute(sql`
    insert into public.google_places_usage (billing_month, requests)
    values (date_trunc('month', now() at time zone 'America/Los_Angeles')::date, 1)
    on conflict (billing_month) do update
      set requests = google_places_usage.requests + 1
      where google_places_usage.requests < ${GOOGLE_PLACES_MONTHLY_LIMIT}
    returning requests
  `);
  return rows.length > 0;
}
