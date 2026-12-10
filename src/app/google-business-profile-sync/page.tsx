import type { Metadata } from 'next';
import { Eye, RefreshCcw, ShieldCheck } from 'lucide-react';
import { IntentPage } from '@/components/intent-page';
import { SyncDemo } from '@/components/marketing-tools';
import { pageMetadata } from '@/lib/seo';
export const metadata: Metadata = pageMetadata('/google-business-profile-sync');
export default function Page() {
  return (
    <IntentPage
      path="/google-business-profile-sync"
      eyebrow="GOOGLE BUSINESS PROFILE HOURS SYNC"
      title={
        <>
          Change your hours once. <em>Keep every listing aligned.</em>
        </>
      }
      description="Sync business hours across your website, Google Search and Google Maps. Publish your website schedule in OpenSync and choose when to send regular and special hours to your connected Google Business Profile on Pro or Business."
      audience="Businesses seeking hours synchronization"
      availabilityNote={{
        title: 'Website widgets are free; Google publishing is a paid feature.',
        text: 'Google Business Profile publishing requires Pro ($9 CAD/month) or Business ($19 CAD/month), authorized access to an eligible location and a configured connection. OpenSync publishes approved changes to Google; it does not automatically copy edits made directly in Google back to your website.',
      }}
      demoLabel="SYNC FLOW PREVIEW"
      Demo={SyncDemo}
      benefits={[
        {
          icon: RefreshCcw,
          title: 'One source of truth',
          text: 'Stop comparing the website, Google listing, and staff notes before every change.',
        },
        {
          icon: Eye,
          title: 'Review before publishing',
          text: 'See exactly what will change at each destination before you approve it.',
        },
        {
          icon: ShieldCheck,
          title: 'A record of every update',
          text: 'Track who published, where it was sent, and whether the destination accepted it.',
        },
      ]}
      screenshot={{
        eyebrow: 'PUBLISHING HISTORY',
        title: 'Know what changed and where',
        text: 'A clear audit trail separates accepted updates from pending or failed delivery.',
        rows: [
          'Friday hours · Website · Published',
          'Friday hours · Google · Accepted',
          'Holiday closure · Website · Scheduled',
        ],
      }}
      workflow={[
        {
          number: '01',
          title: 'Connect your profile',
          text: 'Authorize an eligible Google Business Profile and select the correct location.',
        },
        {
          number: '02',
          title: 'Review the difference',
          text: 'Compare current destination hours with the schedule you are about to publish.',
        },
        {
          number: '03',
          title: 'Publish and verify',
          text: 'Send the update and check its delivery status in your publishing history.',
        },
      ]}
      faq={[
        {
          question: 'Can I update my business hours from my phone?',
          answer: 'OpenSync is available on the web today. An iOS app is in development and coming soon, designed to make quick hours updates more convenient on the go.',
        },
        {
          question: 'How much does Google Business Profile hours sync cost?',
          answer: 'Pro costs $9 CAD per month and Business costs $19 CAD per month. The Free plan includes one location and website widgets but not Google publishing.',
        },
        {
          question: 'Is this a two-way automatic Google hours sync?',
          answer: 'No. OpenSync sends hours you approve to Google and can compare current Google hours. Changes made directly in Google do not automatically update your OpenSync website schedule.',
        },
        {
          question: 'Does an accepted Google update appear instantly?',
          answer:
            'Not always. Accepted means Google received the change; public visibility and review timing are controlled by Google.',
        },
        {
          question: 'Can I sync special holiday hours?',
          answer:
            'Yes. Publish regular and special hours, including holiday closures, to your website and eligible connected Google Business Profile. Website announcements are not sent to Google; Google controls public display.',
        },
        {
          question: 'What do I need to connect Google?',
          answer:
            'You need authorized access to an eligible Business Profile location and a configured OpenSync plan with Google delivery enabled.',
        },
      ]}
      ctaTitle="Keep your business hours up to date."
      ctaText="Publish to your website, then include your connected Google listing whenever you want to send an hours update."
    />
  );
}
