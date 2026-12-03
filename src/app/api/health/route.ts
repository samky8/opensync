import { z } from 'zod';
import { checkOrigin, locationAccess, apiError, rateLimit } from '@/lib/server';
import { HealthCheckCooldownError, runManualHoursHealthCheck } from '@/lib/notification-system';

export async function POST(req: Request) {
  try {
    checkOrigin(req, true);
    const id = z.uuid().parse((await req.json()).id);
    const { user } = await locationAccess(id);
    await rateLimit(`health:${user.id}`, 12);
    return Response.json(await runManualHoursHealthCheck(id));
  } catch (error) {
    if (error instanceof HealthCheckCooldownError)
      return Response.json(
        {
          error: error.message,
          nextManualAt: error.nextManualAt.toISOString(),
        },
        { status: 429, headers: { 'Retry-After': '300' } },
      );
    return apiError(error);
  }
}
