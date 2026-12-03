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
      description="Manage website hours in OpenSync and choose when to send regular and special hours to your connected Google Business Profile."
      audience="Businesses seeking hours synchronization"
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
          question: 'Does an accepted Google update appear instantly?',
          answer:
            'Not always. Accepted means Google received the change; public visibility and review timing are controlled by Google.',
        },
        {
          question: 'Can I sync special holiday hours?',
          answer:
            'OpenSync manages special hours, but destination support and delivery depend on your connected profile and enabled publishing features.',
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
