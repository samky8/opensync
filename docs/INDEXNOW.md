# IndexNow

The production Vercel success event (`vercel.deployment.success`) starts the IndexNow GitHub Actions workflow. Preview deployments are excluded. The script checks the public verification key and fetches the live production XML sitemap; only canonical public URLs on opensync.ca are submitted. For this small marketing site, each successful production deployment submits the full current sitemap. No customer widget URLs, private pages or API URLs are sent.

The verification key is intentionally public, as required by IndexNow. No GitHub secrets or Vercel environment variables are needed.

## First run and troubleshooting

After the key file is deployed, open GitHub Actions > IndexNow production URLs > Run workflow (main) to submit manually if needed. If automatic runs are absent, verify Vercel's Git integration sends repository dispatch events. A local verification without submitting is `python3 scripts/indexnow.py --dry-run`.

HTTP 200 means received; HTTP 202 means received with key validation pending. Neither guarantees crawling or indexing. HTTP 429 indicates excessive submissions; do not rerun repeatedly. Check Bing Webmaster Tools for IndexNow reports and continue using Google Search Console for Google indexing.

IndexNow does not notify Google Search directly.
