alter table public.notification_checks
  add column manual_checked_at timestamptz,
  add column hours_status text not null default 'pending'
    check (hours_status in ('pending', 'healthy', 'issues')),
  add column hours_results jsonb not null default '[]'::jsonb
    check (jsonb_typeof(hours_results) = 'array');

