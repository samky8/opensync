import {
  defaultSchedule,
  days,
  formatIntervals,
  widgetAppearanceFor,
  type Schedule,
  type WidgetType,
} from './domain';

export const publishScopes = [
  'hours',
  'special',
  'announcements',
  'widgets',
  'settings',
  'all',
] as const;
export type PublishScope = (typeof publishScopes)[number];
export const scopeLabels: Record<PublishScope, string> = {
  hours: 'opening hours',
  special: 'special hours',
  announcements: 'announcements',
  widgets: 'website widgets',
  settings: 'business settings',
  all: 'all updates',
};
const fields: Record<PublishScope, (keyof Schedule)[]> = {
  hours: ['weekly'],
  special: ['exceptions'],
  announcements: ['announcements'],
  widgets: ['widget', 'widgetVisibility'],
  settings: ['name', 'category', 'website', 'address', 'logo', 'monogram', 'timezone'],
  all: [
    'name',
    'category',
    'website',
    'address',
    'logo',
    'monogram',
    'timezone',
    'weekly',
    'exceptions',
    'announcements',
    'widgetVisibility',
    'widget',
  ],
};
export function scopedSchedule(
  draft: Schedule,
  published: Schedule | null | undefined,
  scope: PublishScope,
): Schedule {
  const baseline = published || {
    ...defaultSchedule(draft.name, draft.timezone),
    weekly: days.map(() => []),
    category: '',
  };
  return {
    ...baseline,
    ...Object.fromEntries(fields[scope].map((field) => [field, draft[field]])),
  };
}
export function publishChanges(
  draft: Schedule,
  published: Schedule | null | undefined,
  scope: PublishScope,
) {
  const rows: {
    field: keyof Schedule;
    label: string;
    before: string;
    after: string;
    widgetType?: WidgetType;
  }[] = [];
  for (const field of fields[scope]) {
    const add = (label: string, before: string, after: string, widgetType?: WidgetType) => {
      if (before !== after) rows.push({ field, label, before, after, widgetType });
    };
    if (field === 'weekly') {
      draft.weekly.forEach((hours, i) =>
        add(
          days[i],
          published ? formatIntervals(published.weekly[i]) : 'Not published',
          formatIntervals(hours),
        ),
      );
    } else if (field === 'exceptions' || field === 'announcements') {
      const previous = published?.[field] || [];
      const next = draft[field];
      for (const id of new Set([...previous, ...next].map((item) => item.id))) {
        const before = previous.find((item) => item.id === id);
        const after = next.find((item) => item.id === id);
        const describe = (item: typeof before) =>
          !item
            ? ''
            : 'intervals' in item
              ? `${item.label} · ${item.start} – ${item.end} · ${formatIntervals(item.intervals)}`
              : `${item.enabled ? '' : 'Hidden from website · '}${item.message || 'No message'}${item.ctaText ? ` · ${item.ctaText}: ${item.ctaUrl}` : ''}`;
        const announcementLabel =
          after && 'message' in after && after.title
            ? after.title
            : before && !after && 'message' in before && before.title
              ? before.title
              : 'Website update';
        if (field === 'announcements') {
          if (JSON.stringify(before) !== JSON.stringify(after)) {
            rows.push({ field, label: announcementLabel, before: describe(before), after: describe(after) });
          }
        } else {
          add('Holidays & exceptions', describe(before), describe(after));
        }
      }
    } else if (field === 'widget') {
      for (const key of Object.keys(draft.widget) as (keyof Schedule['widget'])[]) {
        if (key === 'overrides') continue;
        if (key === 'showBranding')
          add(
            'OpenSync branding',
            published?.widget.showBranding === false ? 'Hidden' : 'Visible',
            draft.widget.showBranding === false ? 'Hidden' : 'Visible',
          );
        else add(key, String(published?.widget[key] ?? ''), String(draft.widget[key]));
      }
      const previous = published?.widget ?? defaultSchedule().widget;
      for (const [type, name] of [
        ['hours', 'Hours'],
        ['banner', 'Banner'],
        ['status', 'Status'],
      ] as const) {
        const before = widgetAppearanceFor(previous, type);
        const after = widgetAppearanceFor(draft.widget, type);
        const keys = new Set([
          ...Object.keys(previous.overrides?.[type] ?? {}),
          ...Object.keys(draft.widget.overrides?.[type] ?? {}),
        ]);
        for (const key of keys as Set<keyof typeof before>) {
          if (key === 'showBranding')
            add(
              `${name} · OpenSync branding`,
              before[key] === false ? 'Hidden' : 'Visible',
              after[key] === false ? 'Hidden' : 'Visible',
              type,
            );
          else {
            const label = key.replace(/([A-Z])/g, ' $1').toLowerCase();
            add(`${name} · ${label}`, String(before[key]), String(after[key]), type);
          }
        }
      }
    } else if (field === 'widgetVisibility') {
      const defaults = defaultSchedule().widgetVisibility;
      const nextVisibility = draft.widgetVisibility || defaults;
      const previousVisibility = published?.widgetVisibility || defaults;
      for (const key of ['hours', 'banner', 'status'] as const)
        add(
          `${key === 'hours' ? 'Hours' : key === 'banner' ? 'Banner' : 'Status'} widget`,
          previousVisibility[key] ? 'Visible' : 'Hidden',
          nextVisibility[key] ? 'Visible' : 'Hidden',
          key,
        );
    } else if (field === 'logo' || field === 'monogram') {
      if ((published?.[field] || '') !== (draft[field] || ''))
        add(field, published?.[field] ? 'Previous logo' : '', draft[field] ? 'New logo' : '');
    } else {
      add(field, String(published?.[field] ?? ''), String(draft[field] ?? ''));
    }
  }
  return rows;
}
