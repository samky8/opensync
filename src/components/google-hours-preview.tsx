import Image from 'next/image';
import { Clock, MapPin, Pencil } from 'lucide-react';
import { days, formatTime } from '@/lib/domain';
import type { GoogleListing } from '@/lib/google-listing';
import { Button } from './ui/button';
import styles from './google-hours-preview.module.css';

const dayLength = 24 * 60;
const weekLength = days.length * dayLength;
const weekdayIndex = new Map(days.map((day, index) => [day.toUpperCase(), index]));
const dateLabel = new Intl.DateTimeFormat('en-CA', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function minutes(time?: { hours?: number; minutes?: number }) {
  return (time?.hours ?? 0) * 60 + (time?.minutes ?? 0);
}

function clock(minutes: number) {
  const hours = String(Math.floor(minutes / 60) % 24).padStart(2, '0');
  return formatTime(`${hours}:${String(minutes % 60).padStart(2, '0')}`);
}

function isoDate({ year, month, day }: { year: number; month: number; day: number }) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function weeklyHours(listing: GoogleListing) {
  const byDay = days.map(() => [] as { start: number; end: number }[]);
  for (const period of listing.regularHours?.periods ?? []) {
    const openDay = weekdayIndex.get(period.openDay);
    const closeDay = weekdayIndex.get(period.closeDay);
    if (openDay === undefined || closeDay === undefined) continue;
    const start = openDay * dayLength + minutes(period.openTime);
    const end = closeDay * dayLength + minutes(period.closeTime);
    const finish = end <= start ? end + weekLength : end;
    for (let cursor = start; cursor < finish;) {
      const day = Math.floor(cursor / dayLength);
      const midnight = day * dayLength;
      const next = Math.min(midnight + dayLength, finish);
      byDay[day % days.length].push({ start: cursor - midnight, end: next - midnight });
      cursor = next;
    }
  }
  return byDay.map((hours) => {
    const merged: typeof hours = [];
    for (const hour of hours.sort((a, b) => a.start - b.start)) {
      const previous = merged.at(-1);
      if (previous && hour.start <= previous.end) previous.end = Math.max(previous.end, hour.end);
      else merged.push(hour);
    }
    if (merged[0]?.start === 0 && merged[0].end === dayLength) return 'Open 24 hours';
    return merged.length
      ? merged.map(({ start, end }) => `${clock(start)}–${clock(end)}`).join(', ')
      : 'Closed';
  });
}

export function GoogleHoursPreview({
  listing,
  error,
  today,
  onEdit,
}: {
  listing?: GoogleListing;
  error?: string;
  today: string;
  onEdit: () => void;
}) {
  const address = listing?.storefrontAddress;
  const addressText = [...(address?.addressLines ?? []), address?.locality]
    .filter(Boolean)
    .join(', ');
  const special = (listing?.specialHours?.specialHourPeriods ?? [])
    .filter(
      (period) =>
        isoDate(period.closed ? period.startDate : (period.endDate ?? period.startDate)) >= today,
    )
    .sort((a, b) => isoDate(a.startDate).localeCompare(isoDate(b.startDate)));

  return (
    <section className={styles.section} aria-labelledby="google-schedule-heading">
      <div className={styles.heading}>
        <h2 id="google-schedule-heading">Hours on Google</h2>
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Pencil size={15} /> Edit regular hours
        </Button>
      </div>
      {listing ? (
        <article className={styles.preview} aria-label="Google Business Profile hours preview">
          <header className={styles.listingHeader}>
            <Image src="/images/google.svg" width={24} height={24} alt="" />
            <div>
              <span className={styles.source}>Google Business Profile</span>
              <h3>{listing.title}</h3>
              {addressText && (
                <p className={styles.address}>
                  <MapPin size={14} /> {addressText}
                </p>
              )}
            </div>
          </header>
          <div className={styles.hours}>
            <h4>
              <Clock size={17} /> Business hours
            </h4>
            {listing.regularHours?.periods?.length ? (
              <dl className={styles.times}>
                {weeklyHours(listing).map((hours, i) => (
                  <div key={days[i]}>
                    <dt>{days[i]}</dt>
                    <dd>{hours}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className={styles.message}>Google returned no regular hours.</p>
            )}
            {special.length > 0 && (
              <>
                <h4 className={styles.specialHeading}>Upcoming special hours</h4>
                <dl className={styles.times}>
                  {special.map((period, i) => {
                    const start = isoDate(period.startDate);
                    const end = isoDate(period.endDate ?? period.startDate);
                    return (
                      <div key={`${start}-${i}`}>
                        <dt>{dateLabel.format(new Date(start))}</dt>
                        <dd>
                          {period.closed
                            ? 'Closed'
                            : `${clock(minutes(period.openTime))}–${clock(minutes(period.closeTime))}${end > start ? ' next day' : ''}`}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </>
            )}
          </div>
        </article>
      ) : (
        <p className={styles.message} role="status">
          {error || 'Loading current hours from Google…'}
        </p>
      )}
    </section>
  );
}
