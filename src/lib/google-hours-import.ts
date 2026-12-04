import { fullDayIntervals, isFullDay, mins, type Interval } from './domain';

export type GoogleHoursPoint = {
  day?: number;
  hour?: number;
  minute?: number;
};

export type GoogleHoursPeriod = {
  open?: GoogleHoursPoint;
  close?: GoogleHoursPoint;
};

function validPoint(point: GoogleHoursPoint | undefined) {
  return (
    point &&
    Number.isInteger(point.day) &&
    point.day! >= 0 &&
    point.day! <= 6 &&
    Number.isInteger(point.hour ?? 0) &&
    (point.hour ?? 0) >= 0 &&
    (point.hour ?? 0) <= 23 &&
    Number.isInteger(point.minute ?? 0) &&
    (point.minute ?? 0) >= 0 &&
    (point.minute ?? 0) <= 59
  );
}

function time(point: GoogleHoursPoint) {
  return `${String(point.hour ?? 0).padStart(2, '0')}:${String(point.minute ?? 0).padStart(2, '0')}`;
}

function scheduleDay(googleDay: number) {
  return (googleDay + 6) % 7;
}

function addFullDay(weekly: Interval[][], googleDay: number) {
  weekly[scheduleDay(googleDay)] = fullDayIntervals();
}

function addInterval(weekly: Interval[][], googleDay: number, interval: Interval) {
  const day = scheduleDay(googleDay);
  if (isFullDay(weekly[day])) return;
  weekly[day].push(interval);
}

/** Convert Places API weekday numbers (Sunday = 0) to OpenSync's Monday-first schedule. */
export function weeklyFromGooglePeriods(periods: GoogleHoursPeriod[]): Interval[][] {
  const weekly: Interval[][] = Array.from({ length: 7 }, () => []);

  for (const period of periods) {
    if (!validPoint(period.open)) continue;
    const open = period.open!;

    // Places represents a continuously open business with an opening point and no close.
    if (!period.close) {
      for (let day = 0; day < 7; day += 1) addFullDay(weekly, day);
      continue;
    }
    if (!validPoint(period.close)) continue;

    const close = period.close!;
    const openTime = time(open);
    const closeTime = time(close);
    const dayDistance = (close.day! - open.day! + 7) % 7;

    if (dayDistance === 0) {
      if (openTime === closeTime) addFullDay(weekly, open.day!);
      else addInterval(weekly, open.day!, { open: openTime, close: closeTime });
      continue;
    }

    // OpenSync models the usual overnight period on the day it opens.
    if (dayDistance === 1 && closeTime <= openTime) {
      addInterval(weekly, open.day!, { open: openTime, close: closeTime });
      continue;
    }

    // Split unusually long periods across their covered days.
    if (openTime === '00:00') addFullDay(weekly, open.day!);
    else addInterval(weekly, open.day!, { open: openTime, close: '00:00' });
    for (let offset = 1; offset < dayDistance; offset += 1)
      addFullDay(weekly, (open.day! + offset) % 7);
    if (closeTime !== '00:00') addInterval(weekly, close.day!, { open: '00:00', close: closeTime });
  }

  return weekly.map((intervals) =>
    intervals.sort((left, right) => mins(left.open) - mins(right.open)),
  );
}
