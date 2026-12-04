import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { authConfigured, supabase } from './supabase';

export function isOpenSyncAdmin(user: { email?: string; email_confirmed_at?: string }) {
  return Boolean(user.email_confirmed_at && user.email?.toLowerCase() === 'samburke8@live.com');
}

export async function requireOpenSyncAdmin() {
  if (!authConfigured()) redirect('/login');
  const {
    data: { user },
    error,
  } = await (await supabase()).auth.getUser();
  if (error || !user) redirect('/login');
  if (!isOpenSyncAdmin(user)) notFound();
}
