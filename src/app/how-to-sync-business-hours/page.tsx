import type { Metadata } from 'next';
import Link from 'next/link';
import { pageMetadata } from '@/lib/seo';

export const metadata: Metadata = pageMetadata('/how-to-sync-business-hours');

export default function Page() {
  return (
    <main className="document-page" id="main-content">
      <Link href="/" className="brand">
        <span className="brand-mark">o</span>OpenSync<span className="brand-dot">.</span>
      </Link>
      <span className="eyebrow">OPENSYNC PRODUCT GUIDE</span>
      <h1>How to sync business hours across Google and your website</h1>
      <p>
        OpenSync lets businesses manage regular opening hours and holiday exceptions in one
        dashboard, publish live website widgets, and send approved hours updates to a connected
        Google Business Profile. Google displays eligible business hours in Search and Maps.
      </p>
      <h2>What you need</h2>
      <ul>
        <li>An OpenSync account and access to your website’s HTML or embed settings.</li>
        <li>For Google publishing, an eligible Business Profile location you are authorized to manage and an active Pro or Business plan.</li>
      </ul>
      <h2>1. Set your regular business hours</h2>
      <p>
        Add your business, choose its local time zone, and enter its weekly opening hours.
        Add multiple periods for split shifts or use overnight hours when needed.
      </p>
      <h2>2. Add live hours to your website</h2>
      <p>
        Publish your schedule, then copy the widget snippet from Add to your website.
        Insert it into a Custom HTML block on WordPress, a Code Block on Squarespace, an HTML
        embed on Wix, or a Custom Liquid section on Shopify if your site supports custom code.
        Use the iframe snippet if scripts are restricted. The widget displays your published
        OpenSync schedule without needing to edit website text every time you change hours.
      </p>
      <p>
        Installation guides: <Link href="/wordpress-business-hours-widget">WordPress</Link>,{' '}
        <Link href="/wix-business-hours-widget">Wix</Link>,{' '}
        <Link href="/squarespace-business-hours-widget">Squarespace</Link> and{' '}
        <Link href="/free-business-hours-widget">any website</Link>.
      </p>
      <h2>3. Connect Google Business Profile</h2>
      <p>
        In Connections, authorize Google and select the Business Profile location you want to
        manage. Review current Google hours against your OpenSync schedule. Select Google Business
        Profile when reviewing and publishing your hours to send regular and special hours.
      </p>
      <h2>4. Publish holiday hours and verify delivery</h2>
      <p>
        Add a special-hours exception for a holiday, closure or shortened day. Review and publish
        to your website and select Google if you want to send that update too. Check History for
        delivery status. An accepted Google update means Google accepted the request, not that
        the change is already visible to customers. Verify the public listing separately.
        Website announcements and banners are not sent to Google.
      </p>
      <h2>Does OpenSync pull Google hours into my website automatically?</h2>
      <p>
        No. Your published OpenSync schedule is the source for your website widgets. OpenSync
        can compare live Google hours and send approved regular and special hours to Google,
        but edits made directly in Google do not automatically change your website widget.
      </p>
      <h2>Quick updates on the go</h2>
      <p>OpenSync is available on the web today. An iOS app is in development and coming soon for convenient, quick business hours changes away from your desk.</p>
      <h2>Pricing in Canadian dollars</h2>
      <ul>
        <li>Free ($0/month): one location, regular and special hours, three website widgets.</li>
        <li>Pro ($9/month): includes Google publishing, custom widget branding and scheduled updates.</li>
        <li>Business ($19/month): includes Pro features plus multiple locations and staff accounts.</li>
      </ul>
      <p>See <Link href="/#pricing">all plan details</Link> or <Link href="/google-business-profile-sync">Google integration requirements</Link>.</p>
      <p><Link href="/signup">Create your free OpenSync account</Link> or <Link href="/help">visit the help centre</Link>.</p>
    </main>
  );
}
