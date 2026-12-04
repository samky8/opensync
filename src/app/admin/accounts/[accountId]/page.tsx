import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAdminAccount } from '@/lib/admin-accounts';

const dateFormat = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});
const date = (value: string | Date) => `${dateFormat.format(new Date(value))} UTC`;
const googleLabels: Record<string, string> = {
  connected: 'Connected',
  select_location: 'Choose a listing',
  reconnect: 'Needs reconnection',
};
const card = 'rounded-xl border border-slate-200 bg-white p-4 sm:p-5';

export const metadata = { title: 'Admin Account Details' };

export default async function AccountPage({ params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const data = await getAdminAccount(accountId);
  if (!data) notFound();
  const { account, billing, entitlements, workspaces, locations, social, activity, failures } =
    data;
  const locationNames = new Map(locations.map(({ id, name }) => [id, name ?? 'Unnamed profile']));
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL?.match(
    /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/i,
  )?.[1];
  const stripeMode = process.env.STRIPE_SECRET_KEY?.match(/^(?:sk|rk)_(test|live)_/)?.[1];

  return (
    <div className="space-y-5">
      <header>
        <Link href="/admin/accounts" className="text-indigo-700">
          All accounts
        </Link>
        <h1 className="mt-2 break-all text-3xl font-semibold">
          {account.email || 'Account details'}
        </h1>
        <p className="mt-1 break-all text-slate-600">{account.id}</p>
      </header>
      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Account and billing</h2>
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="font-medium">Effective plan</dt>
            <dd className="capitalize">
              {entitlements.plan}
              {entitlements.complimentaryBusiness ? ' (complimentary)' : ''}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Billing status</dt>
            <dd className="capitalize">
              {billing?.status.replaceAll('_', ' ') || 'No subscription'}
            </dd>
          </div>
          <div>
            <dt className="font-medium">OpenSync Pro trial</dt>
            <dd>
              <span className="capitalize">{entitlements.trial.status}</span>
              {entitlements.trial.endsAt && <div>{date(entitlements.trial.endsAt)}</div>}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Signed up</dt>
            <dd>{account.createdAt ? date(account.createdAt) : 'Unknown'}</dd>
          </div>
          <div>
            <dt className="font-medium">Email verification</dt>
            <dd>{account.confirmedAt ? 'Verified' : 'Unverified'}</dd>
          </div>
          {billing?.customerId && (
            <div>
              <dt className="font-medium">Stripe customer</dt>
              <dd className="break-all">{billing.customerId}</dd>
            </div>
          )}
        </dl>
        <div className="mt-4 flex flex-wrap gap-4 text-indigo-700">
          {stripeMode && billing?.customerId && (
            <a
              href={`https://dashboard.stripe.com/${stripeMode === 'test' ? 'test/' : ''}customers/${encodeURIComponent(billing.customerId)}`}
              target="_blank"
              rel="noreferrer"
            >
              Stripe customer ↗
            </a>
          )}
          {project && (
            <a
              href={`https://supabase.com/dashboard/project/${project}/auth/users`}
              target="_blank"
              rel="noreferrer"
            >
              Supabase Auth users ↗
            </a>
          )}
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Workspaces and connections</h2>
        {!workspaces.length && <p>No workspace memberships.</p>}
        {workspaces.map((workspace) => {
          const profiles = locations.filter(({ workspaceId }) => workspaceId === workspace.id);
          return (
            <div key={workspace.id} className="border-t border-slate-200 py-3">
              <h3 className="font-semibold">
                {workspace.name}{' '}
                <span className="font-normal capitalize text-slate-600">· {workspace.role}</span>
              </h3>
              {!profiles.length && <p className="mt-2 text-slate-600">No profiles.</p>}
              {profiles.map((location) => {
                const pages = social.filter(({ locationId }) => locationId === location.id);
                const instagram = pages.filter(({ instagramId }) => instagramId);
                return (
                  <div key={location.id} className="mt-3 rounded-lg bg-slate-50 p-3">
                    <h4 className="mb-2 font-semibold">{locationNames.get(location.id)}</h4>
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <dt className="font-medium">Website widget</dt>
                        <dd>{location.publishedVersion ? 'Published' : 'Unpublished'}</dd>
                      </div>
                      <div>
                        <dt className="font-medium">Google Business Profile</dt>
                        <dd>
                          {location.googleStatus
                            ? (googleLabels[location.googleStatus] ?? location.googleStatus)
                            : 'Not connected'}
                          {location.googleListing && (
                            <span className="break-all"> · {location.googleListing}</span>
                          )}
                          {location.googleUpdatedAt && (
                            <div className="text-slate-600">
                              Updated {date(location.googleUpdatedAt)}
                            </div>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-medium">Facebook</dt>
                        <dd>
                          {pages.length
                            ? pages.map((page) => (
                                <div key={page.id}>
                                  {page.name}{' '}
                                  <span className="text-slate-600">
                                    · Updated {date(page.updatedAt)}
                                  </span>
                                </div>
                              ))
                            : 'Not connected'}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-medium">Instagram</dt>
                        <dd>
                          {instagram.length
                            ? instagram.map((page) => (
                                <div key={page.id}>
                                  {page.instagramName || page.instagramId}{' '}
                                  <span className="text-slate-600">
                                    · Updated {date(page.updatedAt)}
                                  </span>
                                </div>
                              ))
                            : 'Not connected'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
            </div>
          );
        })}
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Recent publishing issues</h2>
        {failures.length ? (
          <ul className="space-y-2">
            {failures.map((item) => (
              <li key={`${item.platform}-${item.id}`}>
                {locationNames.get(item.locationId)} ·{' '}
                <span className="capitalize">{item.platform}</span>
                {' · '}
                {item.status === 'unknown'
                  ? 'Outcome unknown'
                  : item.status === 'retry'
                    ? 'Retry scheduled'
                    : 'Failed'}
                <div className="text-slate-600">{date(item.at)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p>No publishing issues recorded.</p>
        )}
      </section>
      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Recent workspace activity</h2>
        {activity.length ? (
          <ul className="space-y-2">
            {activity.map((item) => (
              <li key={item.id}>
                {locationNames.get(item.locationId)} · {item.message}
                <div className="text-slate-600">{date(item.at)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p>No workspace activity recorded.</p>
        )}
      </section>
    </div>
  );
}
