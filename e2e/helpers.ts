import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const map = (page: Page) => page.getByRole('application', { name: 'Map' });
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Several browsers that start at the same time keep a small computer busy for a while. */
export const expectReady = (page: Page) =>
  expect(page.getByText('Getting the world ready…')).toBeHidden({ timeout: 20_000 });

/** Opens the own world. Whoever is there for the first time is asked where to go. */
export async function open(page: Page): Promise<void> {
  await page.goto('/');
  const own = button(page, 'My World');
  await expect(map(page).or(own)).toBeVisible();
  if (await own.isVisible()) await own.click();
  await expectReady(page);
}

/** What is on the map at this moment, without the controls and the frame that shows the focus. */
export const glance = async (page: Page) =>
  (
    await map(page).screenshot({
      style: `main > :not([role=application]) { visibility: hidden }
        [role=application] { outline: none !important }`,
    })
  ).toString('base64');

/** What is on the screen is accessible, and nothing is cut off. */
export async function expectFitting(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations).toEqual([]);
  const outside = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        'button, select, input, output, svg, h1, h2, h3, p, dl, dd, td, th, header > div',
      ),
    ]
      .filter((element) => element.checkVisibility() && !element.matches('.sr-only'))
      .filter((element) => {
        const { left, right } = element.getBoundingClientRect();
        return (
          left < 0 ||
          right > window.innerWidth ||
          // The address of a link is longer than its field.
          (!element.matches('input') && element.scrollWidth > element.clientWidth + 1)
        );
      })
      .map((element) => element.outerHTML),
  );
  expect(outside).toEqual([]);
}

/** Shows the brushes for the ground, for animals or for the weather. */
export async function openBrushes(
  page: Page,
  group: 'Ground' | 'Animals' | 'Forces of nature',
): Promise<void> {
  if (await page.getByRole('region', { name: 'Brushes' }).isHidden()) {
    await button(page, 'Brushes').click();
  }
  await button(page, group).click();
}
