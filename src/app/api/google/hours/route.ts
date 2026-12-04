import { z } from 'zod';
import { scheduleSchema } from '@/lib/domain';
import { importGoogleBusinessHours } from '@/lib/hours-checker';
import { apiError, checkOrigin, locationAccess, rateLimit } from '@/lib/server';

export async function POST(req: Request) {
  try {
    checkOrigin(req, true);
    const id = z.uuid().parse((await req.json()).id);
    const { location, user } = await locationAccess(id, true);
    await rateLimit(`google-hours-import:${user.id}`, 12);
    const profile = scheduleSchema.parse(location.draft);
    const result = await importGoogleBusinessHours({
      name: profile.name,
      address: profile.address,
      website: profile.website,
    });
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return apiError(error);
  }
}
