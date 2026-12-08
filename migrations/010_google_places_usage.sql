create table public.google_places_usage (
  billing_month date primary key,
  requests integer not null check (requests between 1 and 950)
);

alter table public.google_places_usage enable row level security;
revoke all on public.google_places_usage from public, anon, authenticated;
