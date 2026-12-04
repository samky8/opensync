import { expect, test } from '@playwright/test';

test('Juniper & Oak preview hides setup and shows its channels as connected', async ({ page }) => {
  await page.goto('/demo');

  await expect(page.getByRole('heading', { name: 'Setup progress' })).toBeHidden();

  const channels = page
    .getByRole('heading', { name: 'Connected channels' })
    .locator('xpath=ancestor::section');
  for (const provider of ['Google Business Profile', 'Facebook', 'Instagram']) {
    const row = channels.getByText(provider, { exact: true }).locator('xpath=ancestor::div[1]');
    await expect(row.getByText('Connected', { exact: true })).toBeVisible();
    await expect(channels.getByRole('button', { name: `Connect ${provider}` })).toHaveCount(0);
  }
});

test('connected channels links to the connections page', async ({ page }) => {
  await page.goto('/demo');

  const channelsCard = page
    .getByRole('heading', { name: 'Connected channels' })
    .locator('xpath=ancestor::section');
  await channelsCard.getByRole('button', { name: 'View more', exact: true }).click();

  await expect(page).toHaveURL(/tab=integrations/);
  await expect(page.getByRole('heading', { name: 'Connections', exact: true })).toBeVisible();
});

test('guidance rotates, supports direct selection, and links to the matching screen', async ({ page }) => {
  await page.clock.install();
  await page.goto('/demo');

  const tips = page.getByRole('region', { name: 'Tips & guidance' });
  const first = tips.getByRole('button', { name: /^Tip 1:/ });
  const second = tips.getByRole('button', { name: /^Tip 2:/ });
  const third = tips.getByRole('button', { name: /^Tip 3:/ });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await tips.getByRole('button', { name: 'Pause tip rotation' }).click();
  await tips.getByRole('button', { name: 'Resume tip rotation' }).click();
  await page.locator('main h1').click();
  await page.clock.runFor(30_000);
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await third.click();
  await expect(third).toHaveAttribute('aria-pressed', 'true');
  await expect(tips.getByRole('button', { name: /^Plan holiday or seasonal hours/ })).toHaveCount(0);
  await page.clock.runFor(350);
  await tips.getByRole('button', { name: /^Share a timely update/ }).click();
  await expect(page).toHaveURL(/tab=announcements/);
});

test('manual health checks show real channel results and enforce the cooldown', async ({ page }) => {
  await page.goto('/demo');
  const health = page
    .getByRole('heading', { name: 'System health' })
    .locator('xpath=ancestor::section');

  await expect(health.getByText('Ready to check your hours')).toBeVisible();
  await health.getByRole('button', { name: 'Check now' }).click();
  await expect(health.getByText('Hours are consistent')).toBeVisible();
  await expect(health.getByText('Website hours', { exact: true })).toBeVisible();
  await expect(health.getByRole('button', { name: 'Wait 5m' })).toBeDisabled();
  await expect(health.getByText(/Automatic checks run every 6 hours/)).toBeVisible();
});
