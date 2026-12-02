import { expect, test } from '@playwright/test';

test('regular hours can be generated, copied, and set to 24 hours', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile';
  if (mobile) await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/demo');
  await page.getByRole('button', { name: /^Change usual hours/ }).click();

  const generator = page.getByLabel('Describe your opening hours');
  await expect(generator).toBeVisible();
  const temporarilyClosed = page.getByRole('checkbox', { name: 'Temporarily closed' });
  await temporarilyClosed.check();
  await expect(page.locator('.day-row input:checked')).toHaveCount(0);
  await generator.fill('closed tuesdays, open every other day from 8 am to 7');
  await page.getByRole('button', { name: 'Generate hours', exact: true }).click();
  await expect(temporarilyClosed).not.toBeChecked();
  const tuesday = page.locator('.day-row').filter({ hasText: 'Tuesday' });
  await expect(tuesday.getByRole('checkbox', { name: 'Tuesday' })).not.toBeChecked();
  const monday = page.locator('.day-row').filter({ hasText: 'Monday' });
  await expect(monday.getByLabel('Opening time 1')).toHaveValue('08:00');
  await expect(monday.getByLabel('Closing time 1')).toHaveValue('19:00');

  await generator.fill(
    'closed fridays and sundays. Open Sat and Monday 8-12, and open tuesday, wed, thurs 7-5',
  );
  await page.getByRole('button', { name: 'Generate hours', exact: true }).click();
  await expect(monday.getByLabel('Closing time 1')).toHaveValue('12:00');
  await expect(tuesday.getByLabel('Opening time 1')).toHaveValue('07:00');
  await expect(tuesday.getByLabel('Closing time 1')).toHaveValue('17:00');
  await expect(page.getByRole('checkbox', { name: 'Friday', exact: true })).not.toBeChecked();

  await generator.fill('Mon-Fri 9am-5pm, Sat 10am-2pm, Sun closed');
  await page.getByRole('button', { name: 'Generate hours', exact: true }).click();
  await expect(page.getByText('Hours generated for 7 days. Review them below.')).toBeVisible();

  await expect(monday.getByLabel('Opening time 1')).toHaveValue('09:00');
  await expect(monday.getByLabel('Closing time 1')).toHaveValue('17:00');
  if (mobile) {
    const copy = monday.getByRole('combobox', { name: 'Copy Monday hours' });
    await expect(copy).toBeVisible();
    const row = monday.locator('.period');
    const controls = await row.locator('input, button').evaluateAll((elements) =>
      elements.map((element) => {
        const { top, height } = element.getBoundingClientRect();
        return top + height / 2;
      }),
    );
    expect(Math.max(...controls) - Math.min(...controls)).toBeLessThan(2);
    await copy.selectOption('all');
  } else {
    await expect(monday.getByRole('button', { name: 'Monday → weekdays' })).toBeVisible();
    await monday.getByRole('button', { name: 'Copy to all' }).click();
  }

  const sunday = page.locator('.day-row').filter({ hasText: 'Sunday' });
  await expect(sunday.getByLabel('Opening time 1')).toHaveValue('09:00');
  const alwaysOpen = page.getByRole('checkbox', { name: 'Open 24/7' });
  await expect(alwaysOpen).toHaveCount(1);
  await alwaysOpen.check();
  await expect(alwaysOpen).toBeChecked();
  await expect(page.locator('.day-row input:checked')).toHaveCount(7);
  await expect(page.locator('.day-row').getByText('Open', { exact: true })).toHaveCount(7);
  await expect(generator).toBeVisible();
  await expect(monday.getByLabel('Opening time 1')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await alwaysOpen.uncheck();
  await expect(sunday.getByLabel('Opening time 1')).toHaveValue('09:00');

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: `test-results/regular-hours-${testInfo.project.name}.png`,
    fullPage: true,
  });

  await alwaysOpen.check();
  await page.getByRole('button', { name: 'Publish changes', exact: true }).click();
  const review = page.getByRole('dialog');
  await expect(review.locator('ins').filter({ hasText: 'Open 24 hours' })).toHaveCount(7);
  await review.getByRole('button', { name: 'Next', exact: true }).click();
  await review.getByRole('button', { name: 'Next', exact: true }).click();
  await review.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(review.getByRole('heading', { name: 'Demo update complete' })).toBeVisible();
  await page.reload();
  await expect(alwaysOpen).toBeChecked();
});
