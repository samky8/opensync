import { FreeWidgetEmbed } from '@/components/free-widget-embed';
export const metadata = { robots: { index: false, follow: false } };
export default function Page() {
  return <main id="main-content" className="embed-page"><FreeWidgetEmbed /></main>;
}
