import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CodeXml, MapPin, RefreshCw } from 'lucide-react';
import { RevealHeading } from '@/components/reveal-heading';
import { Button } from '@/components/ui/button';
import { pageMetadata } from '@/lib/seo';

export const metadata: Metadata = pageMetadata('/for-agencies');

const workflow = [
  {
    icon: MapPin,
    title: 'Select each location',
    text: 'Match each client location to its public Google Maps listing. Your agency would only need the listing, and clients could keep updating their hours in Google.',
  },
  {
    icon: CodeXml,
    title: 'Embed the hours',
    text: 'Style the hours widget to fit each client site. The widget would identify Google Maps as the source so visitors know where the hours come from.',
  },
  {
    icon: RefreshCw,
    title: 'Let listing updates flow through',
    text: 'When new hours appear on Google Maps, the widget could pick them up automatically. If the listing is out of date, the widget would reflect the hours Google shows.',
  },
];

export default function AgenciesPage() {
  const supportEmail = process.env.SUPPORT_EMAIL?.trim();
  const subject = encodeURIComponent('OpenSync agency pricing');
  const body = encodeURIComponent(
    'Hi OpenSync,\n\nI’m interested in agency pricing.\n\nAgency name: \nNumber of locations we serve: \nExpected number of locations in the next year: \n\nThanks!',
  );

  return (
    <div className="intent-page">
      <header className="intent-header">
        <Link href="/" className="brand">
          <span className="brand-mark">o</span>OpenSync<span className="brand-dot">.</span>
        </Link>
        <nav aria-label="Primary navigation">
          <Link href="/free-business-hours-widget">Widgets</Link>
          <Button asChild variant="outline">
            <a href="#agency-pricing">Agency pricing</a>
          </Button>
        </nav>
      </header>

      <main id="main-content">
        <nav className="intent-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">For agencies</span>
        </nav>

        <section className="intent-hero">
          <div className="intent-hero-copy">
            <span className="intent-kicker">OPENSYNC FOR AGENCIES</span>
            <RevealHeading>
              Client hours across <em>every location.</em>
            </RevealHeading>
            <p>
              Give every location its own hours widget. With planned Google Maps sourcing, your
              agency could display public listing hours on client websites without asking clients to
              create an OpenSync account or grant access to their Google Business Profile.
            </p>
            <div className="intent-actions">
              <Button asChild>
                <a href="#agency-pricing">
                  See custom pricing <ArrowRight size={16} aria-hidden="true" />
                </a>
              </Button>
            </div>
          </div>
          <aside className="intent-hero-note">
            <span>AGENCY PLAN</span>
            <strong>Custom pricing by location</strong>
            <p>Get a quote based on the total number of locations you serve across client sites.</p>
          </aside>
        </section>

        <section className="intent-benefits" aria-labelledby="agency-workflow">
          <div className="section-heading">
            <span>PLANNED GOOGLE MAPS WORKFLOW</span>
            <h2 id="agency-workflow">Clients update Google. Their sites can follow.</h2>
          </div>
          <div className="benefit-grid">
            {workflow.map(({ icon: Icon, title, text }) => (
              <article key={title}>
                <Icon size={22} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="intent-final" id="agency-pricing" aria-labelledby="agency-plan">
          <span>CUSTOM AGENCY PRICING</span>
          <h2 id="agency-plan">A quote based on the locations you serve.</h2>
          <p>
            Tell us how many client locations you support today and how many you expect to add.
            We’ll use your location count to scope your quote as your portfolio grows.
          </p>
          <Button asChild>
            {supportEmail ? (
              <a href={`mailto:${supportEmail}?subject=${subject}&body=${body}`}>
                Request an agency quote <ArrowRight size={16} aria-hidden="true" />
              </a>
            ) : (
              <Link href="/dashboard?tab=help">
                Request an agency quote <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </Button>
          {!supportEmail && <p>Sign in to send your location count through OpenSync support.</p>}
        </section>
      </main>

      <footer className="intent-footer">
        <Link href="/" className="brand">
          <span className="brand-mark">o</span>OpenSync<span className="brand-dot">.</span>
        </Link>
        <nav aria-label="Footer navigation">
          <Link href="/help">Help</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
