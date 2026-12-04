import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { noIndexMetadata } from '@/lib/seo';

export const metadata = noIndexMetadata;
export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-12">
      <Link href="/dashboard" className="mb-6 inline-flex items-center gap-2 text-indigo-700">
        <ArrowLeft size={16} /> Dashboard
      </Link>
      {children}
    </main>
  );
}
