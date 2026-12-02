import { z } from 'zod';
import { Temporal } from '@js-temporal/polyfill';
export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a valid time');
export const intervalSchema = z
  .object({ open: time, close: time })
  .refine((x) => x.open !== x.close, 'Opening and closing times must differ');
export type Interval = z.infer<typeof intervalSchema>;
export const fullDayIntervals = (): Interval[] => [
  { open: '00:00', close: '12:00' },
  { open: '12:00', close: '00:00' },
];
export function isFullDay(intervals: Interval[]) {
  return (
    intervals.length === 2 &&
    intervals[0].open === '00:00' &&
    intervals[0].close === '12:00' &&
    intervals[1].open === '12:00' &&
    intervals[1].close === '00:00'
  );
}
export const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
function intervalsValid(intervals: Interval[]) {
  const ranges = intervals
    .map((i) => [mins(i.open), mins(i.close) + (i.close < i.open ? 1440 : 0)])
    .sort((a, b) => a[0] - b[0]);
  return ranges.every((r, i) => i === 0 || r[0] >= ranges[i - 1][1]);
}
const intervals = z.array(intervalSchema).max(8).refine(intervalsValid, 'Opening periods overlap');
const safeUrl = z.union([
  z.literal(''),
  z.url().refine((s) => /^https?:\/\//.test(s), 'Use an http or https URL'),
]);
export const announcementStyleColours = {
  none: { font: '#181b1a', background: '#ffffff', border: '#181b1a' },
  information: { font: '#2563eb', background: '#f5f9ff', border: '#2563eb' },
  success: { font: '#18794e', background: '#f2fbf6', border: '#2f9e69' },
  warning: { font: '#a85408', background: '#fffaf0', border: '#a85408' },
  closure: { font: '#b42318', background: '#fff6f5', border: '#b42318' },
  'special hours': { font: '#7038b6', background: '#faf7ff', border: '#7038b6' },
} as const;
const colour = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const widgetAppearance = z.object({
  accent: colour,
  theme: z.enum(['light', 'dark']),
  background: z.union([z.literal('auto'), z.literal('none'), colour]),
  borderColour: z.union([z.literal('auto'), colour]),
  borderWidth: z.number().int().min(0).max(8),
  shadow: z.number().int().min(0).max(4),
  radius: z.number().min(0).max(32),
  showName: z.boolean(),
  showLogo: z.boolean(),
  showBranding: z.boolean(),
  showStatus: z.boolean(),
  highlightToday: z.boolean(),
  collapsible: z.boolean(),
  expandedByDefault: z.boolean(),
  showDividers: z.boolean(),
  scrollText: z.boolean(),
  compact: z.boolean(),
  font: z.enum(['auto', 'system', 'serif', 'rounded', 'humanist', 'mono']),
  fontSize: z.union([z.literal('auto'), z.number().int().min(10).max(24)]),
  alignment: z.enum(['left', 'center']),
  closingSoonMinutes: z.union([z.literal(0), z.literal(15), z.literal(30), z.literal(60)]),
  openingSoonMinutes: z.union([z.literal(0), z.literal(15), z.literal(30), z.literal(60)]),
  timeFormat: z.enum(['auto', '12', '24']),
  weekStart: z.enum(['monday', 'sunday']),
  dayFormat: z.enum(['short', 'long']),
  upcomingSpecialDays: z.union([z.literal(7), z.literal(14), z.literal(30)]),
  language: z.enum(['auto', 'en', 'fr']),
  openLabel: z.string().max(40),
  closedLabel: z.string().max(40),
  openingSoonLabel: z.string().max(40),
  closingSoonLabel: z.string().max(40),
  showNextOpening: z.boolean(),
  showTimezone: z.boolean(),
});
export const bannerSizeControls = [
  { key: 'verticalPadding', label: 'Height', min: 8, max: 40, unit: 'px' },
  { key: 'widthPercent', label: 'Width', min: 50, max: 100, unit: '%' },
] as const;
const bannerSizeDefaults = { verticalPadding: 23, widthPercent: 100 };
type WidgetAppearance = z.infer<typeof widgetAppearance> & typeof bannerSizeDefaults;
export type WidgetType = 'hours' | 'banner' | 'status';
const bannerAppearance = widgetAppearance
  .pick({
    accent: true,
    background: true,
    borderColour: true,
    borderWidth: true,
    shadow: true,
    theme: true,
    font: true,
    fontSize: true,
    radius: true,
    alignment: true,
    scrollText: true,
  })
  .extend({
    verticalPadding: z.number().int().min(bannerSizeControls[0].min).max(bannerSizeControls[0].max),
    widthPercent: z.number().int().min(bannerSizeControls[1].min).max(bannerSizeControls[1].max),
  });
const bannerOverrides = bannerAppearance.partial();
export type BannerPreset = z.infer<typeof bannerOverrides>;
export const sampleCafeLogos = {
  wordmark: '/images/juniper-oak-wordmark.webp',
  monogram: '/images/juniper-oak-logo-transparent.png',
} as const;
const businessLogo = z.union([
  safeUrl,
  z.literal(sampleCafeLogos.wordmark),
  z.literal(sampleCafeLogos.monogram),
  z
    .string()
    .max(400000)
    .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/, 'Choose a valid PNG logo'),
]);
export const scheduleSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    category: z.string().max(80),
    website: safeUrl,
    address: z.string().max(300),
    logo: businessLogo,
    monogram: businessLogo.optional(),
    timezone: z.string().refine((s) => {
      try {
        Temporal.Now.zonedDateTimeISO(s);
        return true;
      } catch {
        return false;
      }
    }, 'Choose a valid IANA time zone'),
    weekly: z.array(intervals).length(7),
    exceptions: z
      .array(
        z
          .object({
            id: z.string(),
            start: z.iso.date(),
            end: z.iso.date(),
            label: z.string().max(120),
            intervals,
          })
          .refine((x) => x.end >= x.start, 'End date must follow start date'),
      )
      .max(100),
    announcements: z
      .array(
        z
          .object({
            id: z.string(),
            title: z.string().max(100),
            message: z.string().max(500),
            messagePosition: z.enum(['below', 'inline']).optional(),
            messageVisible: z.boolean().optional(),
            type: z.enum(['none', 'information', 'success', 'warning', 'closure', 'special hours']),
            fontColour: colour.optional(),
            backgroundColour: colour.optional(),
            borderColour: colour.optional(),
            bannerPreset: bannerOverrides.optional(),
            start: z.iso.datetime(),
            end: z.union([z.iso.datetime(), z.literal('')]),
            enabled: z.boolean(),
            ctaText: z.string().max(60),
            ctaUrl: safeUrl,
          })
          .refine(
            (x) => !x.end || Date.parse(x.end) > Date.parse(x.start),
            'Expiry must be after activation',
          )
          .refine(
            (x) =>
              x.title.trim().length > 0 ||
              (x.messageVisible !== false && x.message.trim().length > 0),
            'Add a title or visible message',
          ),
      )
      .max(50),
    widgetVisibility: z
      .object({
        hours: z.boolean(),
        banner: z.boolean(),
        status: z.boolean(),
      })
      .default({ hours: true, banner: true, status: true }),
    widget: widgetAppearance.extend({
      background: widgetAppearance.shape.background.default('auto'),
      borderColour: widgetAppearance.shape.borderColour.default('auto'),
      borderWidth: widgetAppearance.shape.borderWidth.default(1),
      shadow: widgetAppearance.shape.shadow.default(0),
      showLogo: widgetAppearance.shape.showLogo.default(true),
      showBranding: widgetAppearance.shape.showBranding.default(true),
      showStatus: widgetAppearance.shape.showStatus.default(true),
      highlightToday: widgetAppearance.shape.highlightToday.default(true),
      collapsible: widgetAppearance.shape.collapsible.default(true),
      expandedByDefault: widgetAppearance.shape.expandedByDefault.default(true),
      showDividers: widgetAppearance.shape.showDividers.default(true),
      scrollText: widgetAppearance.shape.scrollText.default(true),
      fontSize: widgetAppearance.shape.fontSize.default('auto'),
      closingSoonMinutes: widgetAppearance.shape.closingSoonMinutes.default(0),
      openingSoonMinutes: widgetAppearance.shape.openingSoonMinutes.default(0),
      timeFormat: widgetAppearance.shape.timeFormat.default('auto'),
      weekStart: widgetAppearance.shape.weekStart.default('monday'),
      dayFormat: widgetAppearance.shape.dayFormat.default('long'),
      upcomingSpecialDays: widgetAppearance.shape.upcomingSpecialDays.default(30),
      language: widgetAppearance.shape.language.default('auto'),
      openLabel: widgetAppearance.shape.openLabel.default('Open now'),
      closedLabel: widgetAppearance.shape.closedLabel.default('Closed now'),
      openingSoonLabel: widgetAppearance.shape.openingSoonLabel.default('Opening soon'),
      closingSoonLabel: widgetAppearance.shape.closingSoonLabel.default('Closing soon'),
      showNextOpening: widgetAppearance.shape.showNextOpening.default(true),
      showTimezone: widgetAppearance.shape.showTimezone.default(true),
      placement: z.enum(['inline', 'top', 'floating']),
      overrides: z
        .object({
          hours: widgetAppearance.omit({ scrollText: true }).partial().optional(),
          banner: bannerOverrides.optional(),
          status: widgetAppearance
            .omit({
              showStatus: true,
              highlightToday: true,
              collapsible: true,
              expandedByDefault: true,
              showDividers: true,
              scrollText: true,
              weekStart: true,
              dayFormat: true,
              upcomingSpecialDays: true,
              showTimezone: true,
            })
            .partial()
            .optional(),
        })
        .optional(),
    }),
  })
  .superRefine((s, ctx) => {
    const ranges = s.weekly.flatMap((ints, d) =>
      ints.map((i) => [
        d * 1440 + mins(i.open),
        d * 1440 + mins(i.close) + (i.close < i.open ? 1440 : 0),
      ]),
    );
    const expanded = [...ranges, ...ranges.map(([a, b]) => [a + 10080, b + 10080])].sort(
      (a, b) => a[0] - b[0],
    );
    if (expanded.some((r, i) => i > 0 && r[0] < expanded[i - 1][1]))
      ctx.addIssue({
        code: 'custom',
        path: ['weekly'],
        message: 'Overnight hours overlap the next day',
      });
    const exc = [...s.exceptions].sort((a, b) => a.start.localeCompare(b.start));
    if (exc.some((e, i) => i > 0 && e.start <= exc[i - 1].end))
      ctx.addIssue({
        code: 'custom',
        path: ['exceptions'],
        message: 'Special-hour date ranges overlap',
      });
  });
export type Schedule = z.infer<typeof scheduleSchema>;
export function widgetAppearanceFor(
  widget: Schedule['widget'],
  type: WidgetType,
): WidgetAppearance {
  return { ...bannerSizeDefaults, ...widget, ...widget.overrides?.[type] };
}

export function savedBannerPreset(widget: Schedule['widget']): BannerPreset {
  const overrides = widget.overrides?.banner;
  return bannerOverrides.parse({
    ...widgetAppearanceFor(widget, 'banner'),
    accent: overrides?.accent,
    background: overrides?.background ?? 'auto',
    borderColour: overrides?.borderColour ?? 'auto',
    borderWidth: overrides?.borderWidth ?? 3,
  });
}

export function customizeWidget(
  widget: Schedule['widget'],
  type: WidgetType,
  changes: Partial<WidgetAppearance>,
): Schedule['widget'] {
  const overrides = { ...widget.overrides };
  const settings = { ...overrides[type], ...changes };
  const defaults = { ...bannerSizeDefaults, ...widget };
  for (const key of Object.keys(settings) as (keyof WidgetAppearance)[]) {
    if (settings[key] === defaults[key]) delete settings[key];
  }
  if (Object.keys(settings).length) overrides[type] = settings;
  else delete overrides[type];
  const next = { ...widget };
  if (Object.keys(overrides).length) next.overrides = overrides;
  else delete next.overrides;
  return next;
}
export function replaceException(
  schedule: Schedule,
  replacement: Schedule['exceptions'][number],
  previousId?: string,
): Schedule {
  const exceptions: Schedule['exceptions'] = [];
  for (const item of schedule.exceptions) {
    if (item.id === previousId) continue;
    if (item.end < replacement.start || item.start > replacement.end) {
      exceptions.push(item);
      continue;
    }
    if (item.start < replacement.start)
      exceptions.push({
        ...item,
        end: Temporal.PlainDate.from(replacement.start).subtract({ days: 1 }).toString(),
      });
    if (item.end > replacement.end)
      exceptions.push({
        ...item,
        id: `${item.id}-after-${replacement.end}`,
        start: Temporal.PlainDate.from(replacement.end).add({ days: 1 }).toString(),
      });
  }
  return { ...schedule, exceptions: [...exceptions, replacement] };
}
export const defaultSchedule = (
  name = 'Your business',
  timezone = 'America/Toronto',
): Schedule => ({
  name,
  timezone,
  category: 'Café',
  website: '',
  address: '',
  logo: '',
  weekly: days.map((_, i) => (i === 6 ? [] : [{ open: '09:00', close: '17:00' }])),
  exceptions: [],
  announcements: [],
  widgetVisibility: { hours: true, banner: true, status: true },
  widget: {
    accent: '#4f46e5',
    theme: 'light',
    background: 'auto',
    borderColour: 'auto',
    borderWidth: 1,
    shadow: 0,
    radius: 16,
    showName: true,
    showLogo: true,
    scrollText: true,
    showBranding: true,
    showStatus: true,
    highlightToday: true,
    collapsible: true,
    expandedByDefault: true,
    showDividers: true,
    compact: false,
    font: 'system',
    fontSize: 'auto',
    alignment: 'left',
    closingSoonMinutes: 0,
    openingSoonMinutes: 0,
    timeFormat: 'auto',
    weekStart: 'monday',
    dayFormat: 'long',
    upcomingSpecialDays: 30,
    language: 'auto',
    openLabel: 'Open now',
    closedLabel: 'Closed now',
    openingSoonLabel: 'Opening soon',
    closingSoonLabel: 'Closing soon',
    showNextOpening: true,
    showTimezone: true,
    placement: 'inline',
  },
});
export function localDate(timezone: string, now = new Date()) {
  return Temporal.Instant.from(now.toISOString())
    .toZonedDateTimeISO(timezone)
    .toPlainDate()
    .toString();
}
export function dayIntervals(s: Schedule, date: string) {
  const exception = s.exceptions.find((e) => e.start <= date && e.end >= date);
  return exception ? exception.intervals : s.weekly[Temporal.PlainDate.from(date).dayOfWeek - 1];
}
export function formatTime(time: string) {
  const h = Number(time.slice(0, 2));
  return `${h % 12 || 12}:${time.slice(3)} ${h >= 12 ? 'PM' : 'AM'}`;
}
export function formatIntervals(ints: Interval[]) {
  if (isFullDay(ints)) return 'Open 24 hours';
  return ints.length
    ? ints
        .map(
          (i) =>
            `${formatTime(i.open)} – ${formatTime(i.close)}${i.close < i.open ? ' (+1 day)' : ''}`,
        )
        .join(', ')
    : 'Closed';
}
export function getStatus(s: Schedule, now = new Date()) {
  const instant = Temporal.Instant.from(now.toISOString()),
    date = instant.toZonedDateTimeISO(s.timezone).toPlainDate();
  const spans: { start: Temporal.Instant; end: Temporal.Instant }[] = [];
  const candidateDates = new Set<string>();
  for (let offset = -1; offset <= 8; offset++)
    candidateDates.add(date.add({ days: offset }).toString());
  for (const exception of s.exceptions) {
    if (exception.end < date.toString()) continue;
    if (exception.start >= date.toString()) {
      candidateDates.add(exception.start);
      candidateDates.add(Temporal.PlainDate.from(exception.start).subtract({ days: 1 }).toString());
    }
    for (let offset = 0; offset <= 7; offset++)
      candidateDates.add(Temporal.PlainDate.from(exception.end).add({ days: offset }).toString());
  }
  const spanCache = new Map<string, typeof spans>();
  function spansFor(ds: string) {
    const cached = spanCache.get(ds);
    if (cached) return cached;
    const result: typeof spans = [];
    const d = Temporal.PlainDate.from(ds);
    for (const i of dayIntervals(s, ds)) {
      const endDate = i.close < i.open ? d.add({ days: 1 }) : d;
      const start = Temporal.ZonedDateTime.from(`${d}T${i.open}[${s.timezone}]`, {
        disambiguation: 'compatible',
      }).toInstant();
      let end = Temporal.ZonedDateTime.from(`${endDate}T${i.close}[${s.timezone}]`, {
        disambiguation: 'compatible',
      }).toInstant();
      // An explicit next-day exception overrides an overnight carry-over at midnight.
      if (
        i.close < i.open &&
        s.exceptions.some((e) => e.start <= endDate.toString() && e.end >= endDate.toString())
      )
        end = Temporal.ZonedDateTime.from(`${endDate}T00:00[${s.timezone}]`).toInstant();
      result.push({ start, end });
    }
    spanCache.set(ds, result);
    return result;
  }
  for (const ds of [...candidateDates].sort()) spans.push(...spansFor(ds));
  spans.sort((a, b) => Temporal.Instant.compare(a.start, b.start));
  const merged: typeof spans = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && Temporal.Instant.compare(span.start, last.end) <= 0) {
      if (Temporal.Instant.compare(span.end, last.end) > 0) last.end = span.end;
    } else merged.push({ ...span });
  }
  const active = merged.find(
    (x) =>
      Temporal.Instant.compare(x.start, instant) <= 0 &&
      Temporal.Instant.compare(instant, x.end) < 0,
  );
  // Test actual local state at each candidate boundary, so a finite search window
  // never fabricates a closing time for adjacent or continuously open periods.
  const boundaries = [...new Set(spans.flatMap((x) => [x.start.toString(), x.end.toString()]))]
    .map((x) => Temporal.Instant.from(x))
    .filter((x) => Temporal.Instant.compare(x, instant) > 0)
    .sort(Temporal.Instant.compare);
  const next = boundaries.find((boundary) => {
    const day = boundary.toZonedDateTimeISO(s.timezone).toPlainDate();
    const localSpans = [
      ...spansFor(day.toString()),
      ...spansFor(day.subtract({ days: 1 }).toString()),
    ];
    const open = localSpans.some(
      (x) =>
        Temporal.Instant.compare(x.start, boundary) <= 0 &&
        Temporal.Instant.compare(boundary, x.end) < 0,
    );
    return open !== !!active;
  });
  const announcement =
    s.announcements
      .filter(
        (a) =>
          a.enabled &&
          Date.parse(a.start) <= now.getTime() &&
          (!a.end || Date.parse(a.end) > now.getTime()),
      )
      .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0] || null;
  const today = dayIntervals(s, date.toString());
  const carries = s.exceptions.some((e) => e.start <= date.toString() && e.end >= date.toString())
    ? []
    : dayIntervals(s, date.subtract({ days: 1 }).toString())
        .filter((i) => i.close < i.open && i.close !== '00:00')
        .map((i) => ({ open: '00:00', close: i.close }));
  return {
    open: !!active,
    date: date.toString(),
    today: [...carries, ...today],
    next: next?.toString() || null,
    nextLabel: next
      ? `${active ? 'Closes' : 'Opens'} ${new Intl.DateTimeFormat('en-CA', { timeZone: s.timezone, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(next.toString()))}`
      : active
        ? 'Open with no scheduled closing'
        : 'No upcoming opening hours',
    announcement,
  };
}
export type Plan = 'free' | 'pro' | 'business';
// PostgreSQL JSONB reorders object keys; equality must be semantic, not insertion-order dependent.
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
export function entitled(
  plan: Plan,
  feature: 'google' | 'scheduling' | 'branding' | 'locations' | 'team',
) {
  return feature === 'locations' || feature === 'team' ? plan === 'business' : plan !== 'free';
}
export function retryDelay(attempt: number) {
  return Math.min(3600, 30 * 2 ** Math.max(0, attempt - 1));
}
export function validateEntitlements(
  next: Schedule,
  previous: Schedule,
  plan: Plan,
  now = new Date(),
) {
  if (plan !== 'free') return;
  if (
    canonical(next.widget) !== canonical(previous.widget) &&
    canonical(next.widget) !== canonical(defaultSchedule().widget)
  )
    throw new Error(
      'Widget customization requires Pro. Reset to Free defaults to save and publish.',
    );
  for (const a of next.announcements) {
    const old = previous.announcements.find((x) => x.id === a.id);
    if (canonical(a) !== canonical(old) && (a.end || Date.parse(a.start) > now.getTime() + 60000))
      throw new Error('Scheduled announcements and automatic expiry require Pro.');
  }
}
export function resetWidgetToDefaults(schedule: Schedule): Schedule {
  return { ...schedule, widget: defaultSchedule().widget };
}
