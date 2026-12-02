import { describe, expect, it } from 'vitest';
import { generateHoursFromText, isFullDay } from '../src/lib/hours-generator';

describe('hours text generator', () => {
  it('separates sentences and keeps comma-separated days under the same hours', () => {
    expect(
      generateHoursFromText(
        'closed fridays and sundays. Open Sat and Monday 8-12, and open tuesday, wed, thurs 7-5',
      ),
    ).toEqual([
      [{ open: '08:00', close: '12:00' }],
      ...Array.from({ length: 3 }, () => [{ open: '07:00', close: '17:00' }]),
      [],
      [{ open: '08:00', close: '12:00' }],
      [],
    ]);
  });
  it.each([
    'Closed Monday - Friday, open weekends 12 -4',
    'closed Mondays through Fridays and open Saturdays and Sundays from noon until 4 p.m.',
    'Weekdays: closed\nWeekends: 12–4',
  ])('understands weekday closures and weekend hours in %s', (description) => {
    expect(generateHoursFromText(description)).toEqual([
      [],
      [],
      [],
      [],
      [],
      [{ open: '12:00', close: '16:00' }],
      [{ open: '12:00', close: '16:00' }],
    ]);
  });

  it.each([
    'open daily 8 am to 8 pm except Wednesdays close later at 9 pm',
    'Open every day 8 a.m. to 8 p.m., but on Wednesdays closes at 9',
    'Daily 8–20; Wed closes at 21:00',
  ])('inherits the opening time for a later closing in %s', (description) => {
    expect(generateHoursFromText(description)).toEqual(
      Array.from({ length: 7 }, (_, day) => [
        { open: '08:00', close: day === 2 ? '21:00' : '20:00' },
      ]),
    );
  });

  it('applies multiple exceptions, including a list of closed days and a later opening', () => {
    expect(
      generateHoursFromText(
        'Daily 8am–8pm except Mon, Wed and Fri, but on Sundays open later at 10',
      ),
    ).toEqual([
      [],
      [{ open: '08:00', close: '20:00' }],
      [],
      [{ open: '08:00', close: '20:00' }],
      [],
      [{ open: '08:00', close: '20:00' }],
      [{ open: '10:00', close: '20:00' }],
    ]);
  });
  it('understands plural closures and fills every other day', () => {
    const expected = Array.from({ length: 7 }, (_, day) =>
      day === 1 ? [] : [{ open: '08:00', close: '19:00' }],
    );
    expect(generateHoursFromText('closed tuesdays, open every other day from 8 am to 7')).toEqual(
      expected,
    );
    expect(generateHoursFromText('open every other day from 8 am to 7, closed Tuesdays')).toEqual(
      expected,
    );
  });
  it('understands day ranges, individual days, and closures', () => {
    expect(generateHoursFromText('Mon-Fri 9am-5pm, Sat 10am-2pm, Sun closed')).toEqual([
      ...Array.from({ length: 5 }, () => [{ open: '09:00', close: '17:00' }]),
      [{ open: '10:00', close: '14:00' }],
      [],
    ]);
  });

  it('understands weekdays, split hours, and lunch closures', () => {
    const result = generateHoursFromText('Weekdays 9-5 but closed for lunch 12-1');
    expect(result[0]).toEqual([
      { open: '09:00', close: '12:00' },
      { open: '13:00', close: '17:00' },
    ]);
    expect(result[5]).toBeNull();
  });

  it('understands daily 24-hour schedules', () => {
    const result = generateHoursFromText('Open daily 24 hours');
    expect(result.every((hours) => hours && isFullDay(hours))).toBe(true);
  });
});
