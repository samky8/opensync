import { expect, it } from 'vitest';
import { weeklyFromGooglePeriods } from '@/lib/google-hours-import';

it('converts Google Sunday-first periods into an editable Monday-first schedule', () => {
  const weekly = weeklyFromGooglePeriods([
    {
      open: { day: 1, hour: 9 },
      close: { day: 1, hour: 17, minute: 30 },
    },
    {
      open: { day: 5, hour: 18 },
      close: { day: 6, hour: 2 },
    },
    {
      open: { day: 0, hour: 10 },
      close: { day: 0, hour: 14 },
    },
  ]);

  expect(weekly).toEqual([
    [{ open: '09:00', close: '17:30' }],
    [],
    [],
    [],
    [{ open: '18:00', close: '02:00' }],
    [],
    [{ open: '10:00', close: '14:00' }],
  ]);
});

it('converts the Places API always-open representation into seven full days', () => {
  const weekly = weeklyFromGooglePeriods([{ open: { day: 0, hour: 0, minute: 0 } }]);

  expect(weekly).toHaveLength(7);
  expect(weekly.every((day) => day.length === 2)).toBe(true);
  expect(weekly[0]).toEqual([
    { open: '00:00', close: '12:00' },
    { open: '12:00', close: '00:00' },
  ]);
});

it('keeps split shifts on the same day and ignores malformed periods', () => {
  const weekly = weeklyFromGooglePeriods([
    { open: { day: 2, hour: 8 }, close: { day: 2, hour: 12 } },
    { open: { day: 2, hour: 13 }, close: { day: 2, hour: 17 } },
    { open: { day: 9, hour: 9 }, close: { day: 9, hour: 17 } },
  ]);

  expect(weekly[1]).toEqual([
    { open: '08:00', close: '12:00' },
    { open: '13:00', close: '17:00' },
  ]);
  expect(weekly.flat()).toHaveLength(2);
});
