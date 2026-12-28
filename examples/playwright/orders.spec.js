import { expect, test } from '@playwright/test';

test('orders page', async ({ page }) => {
  await page.goto(new URL('./orders.html', import.meta.url).href);
  await expect(page).toHaveScreenshot('orders.png', { fullPage: true });
});
