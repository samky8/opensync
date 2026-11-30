import { expect, test } from '@playwright/test';

test('reveals scan steps in sequence and finishes with today and tomorrow', async ({ page }) => {
  await page.goto('/hours-checker?business=http%3A%2F%2F127.0.0.1%3A3000%2F#results');

  const results = page.locator('#results');
  await expect(results.getByText('SCANNING PUBLIC HOURS')).toBeVisible();
  await expect(results.locator('.checker-finding-revealed')).toHaveCount(0);
  await expect(results.locator('.checker-finding-scanning')).toHaveCount(1);
  await expect(results.locator('.checker-hours-proof')).toHaveCount(0);

  await expect(results.locator('.checker-finding-revealed')).toHaveCount(1);
  await expect(results.locator('.checker-finding-scanning')).toContainText('Business website');

  await expect(results.locator('.checker-finding-revealed')).toHaveCount(2);
  await expect(results.getByText('Checked now')).toBeVisible();
  await expect(results.locator('.checker-hours-proof')).toBeVisible();
  await expect(results.locator('.checker-hours-day').nth(0)).toContainText('Today');
  await expect(results.locator('.checker-hours-day').nth(1)).toContainText('Tomorrow');
});
