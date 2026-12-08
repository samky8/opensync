'use client';

import { useEffect, useState } from 'react';
import {
  CalendarDays,
  Check,
  Clock3,
  ExternalLink,
  Globe2,
  MapPin,
  Pencil,
  ScanLine,
} from 'lucide-react';
import type { BusinessHoursCheck, CheckFinding } from '@/lib/hours-checker';

function FindingIcon({ source }: { source: CheckFinding['source'] }) {
  if (source === 'google') return <MapPin size={20} aria-hidden="true" />;
  if (source === 'website') return <Globe2 size={20} aria-hidden="true" />;
  if (source === 'hours') return <CalendarDays size={20} aria-hidden="true" />;
  return <Clock3 size={20} aria-hidden="true" />;
}

function Finding({ finding }: { finding: CheckFinding }) {
  return (
    <article className="checker-finding checker-finding-revealed">
      <span
        className={`checker-result-icon${
          finding.tone === 'good'
            ? ' checker-result-good'
            : finding.tone === 'warn'
              ? ' checker-result-warn'
              : ''
        }`}
      >
        <FindingIcon source={finding.source} />
      </span>
      <div>
        <span>{finding.label}</span>
        <strong>{finding.detail}</strong>
      </div>
      <span
        className={`checker-status${
          finding.tone === 'good'
            ? ' checker-status-good'
            : finding.tone === 'warn'
              ? ' checker-status-warn'
              : ''
        }`}
      >
        {finding.status}
      </span>
    </article>
  );
}

export function HoursScanResults({ result }: { result: BusinessHoursCheck }) {
  const [revealed, setRevealed] = useState(0);
  const complete = revealed >= result.findings.length;

  useEffect(() => {
    setRevealed(0);
    let count = 0;
    let interval: number | undefined;
    const first = window.setTimeout(() => {
      count = 1;
      setRevealed(Math.min(count, result.findings.length));
      interval = window.setInterval(() => {
        count += 1;
        setRevealed(Math.min(count, result.findings.length));
        if (count >= result.findings.length) window.clearInterval(interval);
      }, 520);
    }, 420);
    return () => {
      window.clearTimeout(first);
      if (interval) window.clearInterval(interval);
    };
  }, [result]);

  const next = result.findings[revealed];
  const statusText = result.schedule.temporarilyClosed
    ? 'Temporarily closed'
    : result.schedule.openNow === true
      ? 'Open now'
      : result.schedule.openNow === false
        ? 'Closed now'
        : 'Live status not published';

  return (
    <>
      <div className="checker-results-heading">
        <div>
          <span>{complete ? 'LIVE SCAN RESULTS' : 'SCANNING PUBLIC HOURS'}</span>
          <h2 id="checker-results-title">{result.name}</h2>
        </div>
        <span className={`checker-example-badge${complete ? ' is-complete' : ' is-scanning'}`}>
          {complete ? (
            <Check size={12} aria-hidden="true" />
          ) : (
            <ScanLine size={12} aria-hidden="true" />
          )}
          {complete ? 'Checked now' : `Checking ${revealed + 1} of ${result.findings.length}`}
        </span>
      </div>

      <div className="checker-report" aria-live="polite" aria-busy={!complete}>
        {result.findings.slice(0, revealed).map((finding) => (
          <Finding key={`${finding.source}-${finding.label}`} finding={finding} />
        ))}
        {!complete && next ? (
          <article className="checker-finding checker-finding-scanning">
            <span className="checker-result-icon">
              <FindingIcon source={next.source} />
              <i aria-hidden="true" />
            </span>
            <div>
              <span>{next.label}</span>
              <strong>Scanning public data…</strong>
              <em aria-hidden="true">
                <i />
              </em>
            </div>
            <span className="checker-status">Checking</span>
          </article>
        ) : null}
      </div>

      {complete && result.googleMatch ? (
        <section className="checker-google-match" aria-label="Matched Google Business Profile">
          <div>
            <span>GOOGLE MATCH</span>
            <strong>{result.googleMatch.name}</strong>
            {result.googleMatch.address ? <small>{result.googleMatch.address}</small> : null}
            {result.googleMatch.mapsUrl ? (
              <a href={result.googleMatch.mapsUrl} target="_blank" rel="noreferrer">
                View on Google Maps <ExternalLink size={12} aria-hidden="true" />
              </a>
            ) : null}
          </div>
          <details>
            <summary>
              <Pencil size={13} aria-hidden="true" /> Edit Google match
            </summary>
            <form action="/hours-checker#results" method="get">
              <label htmlFor="checker-google-maps-url">
                Google Maps URL for the correct business
              </label>
              <div>
                <input
                  id="checker-google-maps-url"
                  name="business"
                  type="url"
                  inputMode="url"
                  placeholder="https://maps.app.goo.gl/..."
                  required
                />
                <button type="submit">Check this listing</button>
              </div>
            </form>
          </details>
        </section>
      ) : null}

      {complete ? (
        <section
          className="checker-hours-proof checker-hours-proof-revealed"
          aria-label="Current opening hours"
        >
          <div className="checker-hours-proof-status">
            <span
              className={result.schedule.openNow === true ? 'is-open' : ''}
              aria-hidden="true"
            />
            <div>
              <small>RIGHT NOW · {result.schedule.source.toUpperCase()}</small>
              <strong>{statusText}</strong>
            </div>
          </div>
          <div className="checker-hours-day">
            <span>Today · {result.schedule.today.day}</span>
            <strong>{result.schedule.today.hours}</strong>
          </div>
          <div className="checker-hours-day">
            <span>Tomorrow · {result.schedule.tomorrow.day}</span>
            <strong>{result.schedule.tomorrow.hours}</strong>
          </div>
        </section>
      ) : null}
    </>
  );
}
