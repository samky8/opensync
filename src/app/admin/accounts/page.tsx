import Link from 'next/link';
import { listAdminAccounts } from '@/lib/admin-accounts';

export const metadata = { title: 'Admin Accounts' };

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; after?: string | string[] }>;
}) {
  const { q, after } = await searchParams;
  const query = typeof q === 'string' ? q.trim().slice(0, 160) : '';
  const cursor = typeof after === 'string' ? after : '';
  const { accounts, next } = await listAdminAccounts(query, cursor);

  return (
    <>
      <h1 className="mb-5 text-3xl font-semibold">Accounts</h1>
      <form className="mb-5 flex flex-wrap items-end gap-2" action="/admin/accounts">
        <label className="grid grow gap-1 font-medium">
          Search accounts
          <input
            name="q"
            type="search"
            maxLength={160}
            defaultValue={query}
            placeholder="Email, business name, or account or Stripe customer ID"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
          />
        </label>
        <button className="rounded-lg bg-indigo-700 px-4 py-2 text-white">Search</button>
        {query && (
          <Link className="px-2 py-2 text-indigo-700" href="/admin/accounts">
            Clear
          </Link>
        )}
      </form>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th scope="col" className="px-4 py-3">
                Account
              </th>
              <th scope="col" className="px-4 py-3">
                Signed up (UTC)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {accounts.map((account) => (
              <tr key={account.id}>
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/accounts/${account.id}`}
                    prefetch={false}
                    className="break-all font-medium text-indigo-700 hover:underline"
                  >
                    {account.email || account.id}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  {account.createdAt
                    ? new Date(account.createdAt).toISOString().slice(0, 10)
                    : 'Unknown'}
                </td>
              </tr>
            ))}
            {!accounts.length && (
              <tr>
                <td className="px-4 py-5" colSpan={2}>
                  No accounts found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <nav aria-label="Account pages" className="mt-4 flex gap-4 text-indigo-700">
        {cursor && (
          <Link href={{ pathname: '/admin/accounts', query: { q: query } }}>First page</Link>
        )}
        {next && (
          <Link
            prefetch={false}
            href={{ pathname: '/admin/accounts', query: { q: query, after: next } }}
          >
            Next page
          </Link>
        )}
      </nav>
    </>
  );
}
