import { expect, test } from '@playwright/test';

test('order page', async ({ page }) => {
  await page.goto(new URL(process.env.DEMO_PAGE, import.meta.url).href);
  await expect(page).toHaveScreenshot('order.png', { fullPage: true });
});
