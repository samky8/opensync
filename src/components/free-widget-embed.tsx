'use client';
import { useEffect, useState } from 'react';
import { Widget } from '@/components/widget';
import { scheduleSchema, type Schedule } from '@/lib/domain';

export function FreeWidgetEmbed() {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  useEffect(() => {
    try {
      const fragment = window.location.hash.slice(1);
      if (!fragment || fragment.length > 1500000) return;
      const parsed = scheduleSchema.safeParse(JSON.parse(decodeURIComponent(fragment)));
      if (!parsed.success) return;
      const data = parsed.data;
      setSchedule({
        ...data,
        logo: data.logo.startsWith('data:image/png;base64,') ? data.logo : '',
        website: '', address: '', announcements: [],
        widgetVisibility: { hours: true, status: true, banner: false },
        widget: { ...data.widget, overrides: undefined, showBranding: true },
      });
    } catch { /* Invalid embed data is not rendered. */ }
  }, []);
  return schedule ? <Widget schedule={schedule} /> : <p className="muted">Business hours are unavailable.</p>;
}
