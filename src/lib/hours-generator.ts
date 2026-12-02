import { fullDayIntervals, type Interval } from './domain';

export { fullDayIntervals, isFullDay } from './domain';

const dayAliases = [
  ['mon', 'monday'],
  ['tue', 'tues', 'tuesday'],
  ['wed', 'weds', 'wednesday'],
  ['thu', 'thur', 'thurs', 'thursday'],
  ['fri', 'friday'],
  ['sat', 'saturday'],
  ['sun', 'sunday'],
];

const aliasToDay = new Map(
  dayAliases.flatMap((aliases, day) => aliases.map((alias) => [alias, day])),
);
const dayWord =
  '(?:mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const otherDays = /\b(?:every other day|(?:all )?(?:the )?other days|the rest of the week)\b/;
const dayGroup = `(?:${dayWord}s?|weekdays?|weekends?|daily|every\\s*day|all\\s+week|${otherDays.source})`;
const clock = '\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?';

function daysIn(text: string) {
  if (/\b(?:daily|every\s*day|all\s+week)\b/.test(text)) return [0, 1, 2, 3, 4, 5, 6];
  if (/\bweekdays?\b/.test(text)) return [0, 1, 2, 3, 4];
  if (/\bweekends?\b/.test(text)) return [5, 6];

  const range = text.match(
    new RegExp(`\\b(${dayWord})s?\\s*(?:-|to|through|thru)\\s*(${dayWord})s?\\b`),
  );
  if (range) {
    const start = aliasToDay.get(range[1]);
    const end = aliasToDay.get(range[2]);
    if (start !== undefined && end !== undefined) {
      const result: number[] = [];
      for (let day = start; ; day = (day + 1) % 7) {
        result.push(day);
        if (day === end) break;
      }
      return result;
    }
  }

  return [...text.matchAll(new RegExp(`\\b(${dayWord})s?\\b`, 'g'))]
    .map((match) => aliasToDay.get(match[1]))
    .filter((day): day is number => day !== undefined);
}

function clockTime(value: string, otherValue: string, isStart: boolean) {
  const match = value.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? '0');
  const period = match[3];
  if (minute > 59 || hour > 24 || (period && hour > 12) || (hour === 24 && minute > 0)) return null;
  if (period) hour = (hour % 12) + (period === 'pm' ? 12 : 0);
  else if (hour === 24) hour = 0;
  else if (hour <= 12) {
    const other = otherValue.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
    const otherHour = Number(other?.[1] ?? 0);
    const otherPeriod = other?.[3];
    if (isStart && otherPeriod === 'pm' && hour > otherHour) {
      // "9-5pm" means 9am-5pm, while "1-5pm" means 1pm-5pm.
    } else if (isStart && otherPeriod) hour = (hour % 12) + (otherPeriod === 'pm' ? 12 : 0);
    else if (!isStart && otherPeriod) {
      if (otherPeriod === 'pm' && hour > otherHour) hour += 12;
      if (otherPeriod === 'am' && hour <= otherHour) hour += 12;
    } else if (!isStart) {
      const startHour = Number(other?.[1] ?? 0);
      if (hour <= startHour && startHour >= 5 && startHour <= 12) hour += 12;
    }
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function timeRanges(text: string) {
  const rangePattern = new RegExp(`(?<![\\d:])(${clock})\\s*(?:-|to)\\s*(${clock})(?![\\d:])`, 'g');
  return [...text.matchAll(rangePattern)].flatMap((match) => {
    const open = clockTime(match[1], match[2], true);
    const close = clockTime(match[2], match[1], false);
    return open && close && open !== close
      ? [{ interval: { open, close } satisfies Interval, index: match.index ?? 0 }]
      : [];
  });
}

function readBoundaryChange(clause: string, action: 'open' | 'close') {
  return clause
    .match(
      new RegExp(`\\b${action}(?:s|ing)?\\s+(?:(?:earlier|later)\\s+)?at\\s+(${clock})(?![\\d:])`),
    )?.[1]
    .trim();
}

function adjustedBoundary(value: string, original: string) {
  const explicit = clockTime(value, '', true);
  if (!explicit || !/^(?:[1-9]|1[0-2])(?::\d{2})?$/.test(value)) return explicit;
  const hour = Number(explicit.slice(0, 2)) % 12;
  const originalHour = Number(original.slice(0, 2));
  const closestHour =
    Math.abs(originalHour - hour) <= Math.abs(originalHour - hour - 12) ? hour : hour + 12;
  return `${String(closestHour).padStart(2, '0')}${explicit.slice(2)}`;
}

function adjustDay(hours: Interval[] | null, opening?: string, closing?: string) {
  if (!hours?.length) return null;
  const first = hours[0];
  const last = hours[hours.length - 1];
  const open = opening ? adjustedBoundary(opening, first.open) : first.open;
  const close = closing ? adjustedBoundary(closing, last.close) : last.close;
  if (!open || !close) return null;
  const updated = hours.map((period, index) => ({
    open: index === 0 ? open : period.open,
    close: index === hours.length - 1 ? close : period.close,
  }));
  return updated.some((period) => period.open === period.close) ? null : updated;
}

function subtract(intervals: Interval[], exclusions: Interval[]) {
  let result = intervals;
  for (const exclusion of exclusions) {
    result = result.flatMap((interval) => {
      if (interval.close < interval.open || exclusion.close < exclusion.open) return [interval];
      if (exclusion.open <= interval.open && exclusion.close >= interval.close) return [];
      if (exclusion.close <= interval.open || exclusion.open >= interval.close) return [interval];
      const pieces: Interval[] = [];
      if (exclusion.open > interval.open)
        pieces.push({ open: interval.open, close: exclusion.open });
      if (exclusion.close < interval.close)
        pieces.push({ open: exclusion.close, close: interval.close });
      return pieces;
    });
  }
  return result;
}

export type GeneratedHours = Array<Interval[] | null>;

const statusPrefix = '(?:open|closed|not open)\\s+';
const namedDays = `(?:on\\s+)?${dayGroup}\\b`;
const clauseStart = `(?:${statusPrefix})?${namedDays}`;

function splitScheduleClauses(text: string) {
  // A comma can separate two schedules or continue a list of days.
  const separators = new RegExp(
    `([;\\n]|\\.(?=\\s|$)|,\\s*(?=${clauseStart})|\\s+and\\s+(?=${statusPrefix}${namedDays}))`,
    'g',
  );
  const pieces = text.split(separators);
  const clauses: string[] = [];
  let clause = pieces[0];
  for (let index = 1; index < pieces.length; index += 2) {
    const separator = pieces[index];
    const next = pieces[index + 1];
    if (separator.startsWith(',')) {
      const startsWithStatus = new RegExp(`^${statusPrefix}`).test(next);
      const hasHours =
        timeRanges(clause).length ||
        readBoundaryChange(clause, 'open') ||
        readBoundaryChange(clause, 'close') ||
        /\b(?:all day|24\s*(?:hours?|hrs?))\b/.test(clause);
      const closedBeforeNewHours =
        /\b(?:closed|not open)\b/.test(clause) &&
        (timeRanges(next).length ||
          readBoundaryChange(next, 'open') ||
          readBoundaryChange(next, 'close'));
      if (!startsWithStatus && !hasHours && !closedBeforeNewHours) {
        clause += separator + next;
        continue;
      }
    }
    clauses.push(clause);
    clause = next;
  }
  clauses.push(clause);
  return clauses.map((part) => part.trim()).filter(Boolean);
}

export function generateHoursFromText(input: string): GeneratedHours {
  const text = input
    .toLowerCase()
    .replaceAll(/\b([ap])\.\s*m\.?/g, '$1m')
    .replaceAll(/[.](?=\s*(?:m\b|$))/g, '')
    .replaceAll(/[–—]/g, '-')
    .replaceAll(/\bnoon\b/g, '12pm')
    .replaceAll(/\bmidnight\b/g, '12am')
    .replaceAll(/\bfrom\s+/g, '')
    .replaceAll(/\buntil\b/g, 'to')
    .replaceAll(/[^\S\n]+/g, ' ')
    .trim();
  if (!text) throw new Error('Describe your opening hours first.');

  const exceptionStart = new RegExp(
    `\\s*,?\\s*\\b(?:except(?:\\s+for)?|but)\\s+(?=${clauseStart})`,
    'g',
  );
  const [base, ...exceptions] = text.split(exceptionStart);
  const clauses = splitScheduleClauses(base);
  const generated: GeneratedHours = Array.from({ length: 7 }, () => null);
  const remainingClauses = clauses.filter((clause) => otherDays.test(clause));

  for (const { clause, exception } of [
    ...[...clauses.filter((clause) => !otherDays.test(clause)), ...remainingClauses].map(
      (clause) => ({ clause, exception: false }),
    ),
    ...exceptions.flatMap((group) =>
      splitScheduleClauses(group).map((clause) => ({ clause, exception: true })),
    ),
  ]) {
    const appliesToRemaining = otherDays.test(clause);
    const selectedDays = appliesToRemaining
      ? generated.flatMap((hours, day) => (hours === null ? [day] : []))
      : daysIn(clause);
    if (appliesToRemaining && selectedDays.length === 7) {
      throw new Error('Name the days with different hours before using “every other day”.');
    }
    if (!selectedDays.length) continue;
    const ranges = timeRanges(clause);
    const opening = readBoundaryChange(clause, 'open');
    const closing = readBoundaryChange(clause, 'close');
    let intervals: Interval[];
    if (/\b(?:closed|not open)\b/.test(clause) && !/\b(?:lunch|break|except)\b/.test(clause)) {
      intervals = [];
    } else if (/\b(?:24\s*(?:hours?|hrs?)|open\s+all\s+day|all\s+day)\b/.test(clause)) {
      intervals = fullDayIntervals();
    } else if (!ranges.length && (opening || closing)) {
      for (const day of selectedDays) {
        const updated = adjustDay(generated[day], opening, closing);
        if (!updated)
          throw new Error(
            'Include regular hours before describing a day that opens or closes at a different time.',
          );
        generated[day] = updated;
      }
      continue;
    } else if (!ranges.length && exception) {
      const dayNamesOnly = clause
        .replace(new RegExp(`\\b${dayGroup}\\b`, 'g'), '')
        .replace(/\b(?:and|on|to|through|thru)\b|[\s,.-]/g, '');
      if (dayNamesOnly) throw new Error('Include opening and closing times for each exception.');
      intervals = [];
    } else {
      const exclusions = ranges.filter(({ index }) =>
        /(?:closed|lunch|break|except)\b[^,;]{0,24}$/.test(
          clause.slice(Math.max(0, index - 64), index),
        ),
      );
      intervals = ranges
        .filter((range) => !exclusions.includes(range))
        .map(({ interval }) => interval);
      intervals = subtract(
        intervals,
        exclusions.map(({ interval }) => interval),
      );
      if (!intervals.length) continue;
    }
    selectedDays.forEach((day) => (generated[day] = structuredClone(intervals)));
  }

  if (generated.every((day) => day === null)) {
    throw new Error('Add days and times, such as “Mon–Fri 9 AM–5 PM, Sat 10 AM–2 PM”.');
  }
  return generated;
}
