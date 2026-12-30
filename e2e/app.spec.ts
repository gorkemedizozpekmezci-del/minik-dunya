import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import { writeLink } from '../src/share/link.ts';
import { GOLDEN } from '../src/sim/golden.ts';
import { readyWorld } from '../src/worlds/index.ts';

const map = (page: Page) => page.getByRole('application', { name: 'Map' });
const card = (page: Page) => page.getByRole('region', { name: 'The animal you follow' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const worlds = (page: Page) => page.getByRole('dialog', { name: 'Worlds' });
/** A world in the list. */
const saved = (page: Page, name: string) =>
  worlds(page).getByRole('listitem', { name, exact: true });

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText('Getting the world ready…')).toBeHidden();
}

/**
 * A new world begins differently every time. This one is always the same and starts paused, so that a
 * click always meets the same land: nobody can put a wolf into a lake.
 */
async function openKnown(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/${await writeLink(readyWorld('lakeside', 7))}`);
  await expect(page.getByText('Getting the world ready…')).toBeHidden();
  await button(page, 'Close the message').click();
}

/** What is on the map at this moment. */
const glance = (page: Page) =>
  map(page).evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

/** What is on the map of a paused world, when the camera has come to rest. Slow computers need longer. */
async function look(page: Page): Promise<string> {
  await page.waitForTimeout(700);
  let last = await glance(page);
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(400);
    const next = await glance(page);
    if (next === last) return next;
    last = next;
  }
  throw new Error('The map does not come to rest');
}

async function expectMotion(page: Page): Promise<void> {
  const before = await glance(page);
  await expect.poll(() => glance(page)).not.toBe(before);
}

test('this browser gets the same world as every other one', async ({ page }) => {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'e2e/engine.ts', formats: ['iife'], name: 'engine' },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!bundle || !('output' in bundle)) throw new Error('The engine was not built');
  await page.goto('/');
  await page.addScriptTag({ content: bundle.output[0].code });
  const results = await page.evaluate(
    (ticks) =>
      (window as unknown as { engine: typeof import('./engine.ts') }).engine.fingerprints(ticks),
    GOLDEN.map(({ tick }) => tick),
  );
  expect(results).toEqual(GOLDEN.map(({ fingerprint }) => fingerprint));
});

test('nothing is loaded from elsewhere, and nothing goes wrong', async ({ page, baseURL }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await open(page);
  await button(page, '5×').click();
  await button(page, 'Follow the next animal').click();
  await page.waitForTimeout(3000);
  expect(requests.length).toBeGreaterThan(3);
  expect(requests.filter((url) => !url.startsWith(`${baseURL ?? ''}/`))).toEqual([]);
  expect(errors).toEqual([]);
});

test('an animal can be followed with a click', async ({ page }) => {
  await open(page);
  // The camera brings the animal to the middle of the screen, unless it is at an edge of the map.
  let name = '';
  for (let i = 0; i < 20 && name === ''; i++) {
    await button(page, 'Follow the next animal').click();
    await page.waitForTimeout(900);
    await button(page, 'Pause').click();
    const before = await look(page);
    await map(page).focus();
    await page.keyboard.press('Escape');
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    expect(before).not.toBe(await look(page));
    await map(page).click({ position: { x: width / 2, y: height / 2 } });
    if (await card(page).isVisible()) name = await card(page).getByRole('heading').innerText();
    else await button(page, 'Play').click();
  }
  expect(name).not.toBe('');
  await expect(page.getByRole('status')).toContainText(`Following ${name}`);
  await expect(card(page).getByTestId('activity')).not.toBeEmpty();
  await expect(card(page).getByRole('meter')).toHaveCount(3);

  // It goes on living while it is followed.
  const water = card(page).getByRole('meter', { name: 'Water' });
  const before = await water.getAttribute('aria-valuenow');
  await button(page, '5×').click();
  await button(page, 'Play').click();
  await expect(async () => {
    // It may also have come to its end.
    if ((await water.count()) > 0) {
      expect(await water.getAttribute('aria-valuenow')).not.toBe(before);
    }
  }).toPass();

  await button(page, 'Stop following').click();
  await expect(card(page)).toBeHidden();
  await expect(map(page)).toBeFocused();
});

test('a pause stops everything, and the map can still be moved', async ({ page }) => {
  await open(page);
  await expectMotion(page);
  await button(page, 'Pause').click();
  const still = await look(page);
  expect(await look(page)).toBe(still);

  await button(page, 'Zoom in').click();
  const closer = await look(page);
  expect(closer).not.toBe(still);
  await page.mouse.move(700, 400);
  await page.mouse.down();
  await page.mouse.move(600, 340, { steps: 5 });
  await page.mouse.up();
  await expect(card(page)).toBeHidden();
  const moved = await look(page);
  expect(moved).not.toBe(closer);
  await page.mouse.wheel(0, 120);
  expect(await look(page)).not.toBe(moved);
});

test('everything works with the keyboard', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Tab');
  await expect(map(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(button(page, 'Play')).toBeVisible();

  await page.keyboard.press('n');
  const first = await card(page).getByRole('heading').innerText();
  await page.keyboard.press('n');
  await expect(card(page).getByRole('heading')).not.toHaveText(first);
  await page.keyboard.press('Shift+N');
  await expect(card(page).getByRole('heading')).toHaveText(first);

  const track = button(page, 'Track');
  await expect(track).toHaveAttribute('aria-pressed', 'true');
  const here = await look(page);
  // One of them always leads away from the edge of the map.
  for (const key of ['ArrowLeft', 'ArrowDown']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await page.keyboard.up(key);
  }
  await expect(track).toHaveAttribute('aria-pressed', 'false');
  const there = await look(page);
  expect(there).not.toBe(here);
  await page.keyboard.press('+');
  expect(await look(page)).not.toBe(there);

  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
});

test('another world can be chosen', async ({ page }) => {
  await open(page);
  const population = page.getByLabel('Population', { exact: true });
  await expect(population.getByRole('definition').first()).not.toHaveText('0');
  await button(page, 'Follow the next animal').click();
  const before = await glance(page);

  await button(page, 'Worlds').click();
  const dialog = worlds(page);
  await expect(saved(page, 'Lakeside')).toContainText('Open now');
  // Escape only closes the dialog.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(card(page)).toBeVisible();

  await button(page, 'Worlds').click();
  await dialog.getByRole('button', { name: 'Empty Land' }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page)).toBeHidden();
  await expect(population.getByRole('definition')).toHaveText(['0', '0', '0', '0']);
  expect(await glance(page)).not.toBe(before);
  await expect(map(page)).toBeFocused();

  // Rabbits are the first to come.
  await button(page, '5×').click();
  await expect(population.getByRole('definition').first()).not.toHaveText('0', { timeout: 15_000 });

  // The largest map after a smaller one.
  await button(page, 'Worlds').click();
  await dialog.getByRole('button', { name: 'Islands' }).click();
  await expect(population.getByRole('definition').nth(3)).not.toHaveText('0');
  await expectMotion(page);
});

test('brushes change the world, and an undo takes it back', async ({ page }) => {
  await openKnown(page);
  const before = await look(page);
  const wolves = page.getByLabel('Population', { exact: true }).getByRole('definition').nth(3);
  const count = Number(await wolves.innerText());

  await button(page, 'Brushes').click();
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
  await button(page, 'Sand').click();
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(700, 420, { steps: 3 });
  await page.mouse.up();
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'false');
  await button(page, 'Brushes').click();
  await expect(page.getByRole('region', { name: 'Brushes' })).toBeHidden();
  expect(await look(page)).not.toBe(before);
  // Safari does not focus a button that is clicked. The keys work without a focus too.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press('Control+z');
  expect(await look(page)).toBe(before);

  await button(page, 'Brushes').click();
  await button(page, 'Add a wolf').click();
  await map(page).click({ position: { x: 550, y: 360 } });
  await expect(wolves).toHaveText(String(count + 1));
  // The other button of the mouse still moves the map.
  const here = await look(page);
  await page.mouse.move(400, 300);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(500, 200, { steps: 3 });
  await page.mouse.up({ button: 'right' });
  expect(await look(page)).not.toBe(here);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(400, 300, { steps: 3 });
  await page.mouse.up({ button: 'right' });
  await expect(wolves).toHaveText(String(count + 1));

  await button(page, 'Take animals away').click();
  await button(page, 'Large').click();
  await map(page).click({ position: { x: 550, y: 360 } });
  await expect(wolves).not.toHaveText(String(count + 1));
  await button(page, 'Undo').click();
  await expect(wolves).toHaveText(String(count + 1));
  await page.keyboard.press('Control+z');
  await expect(wolves).toHaveText(String(count));
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
});

test('brushes work with the keyboard', async ({ page }) => {
  await openKnown(page);
  await button(page, 'Brushes').click();
  await button(page, 'Rock').focus();
  await page.keyboard.press('Enter');
  await button(page, 'Small').focus();
  await page.keyboard.press('Enter');
  await map(page).focus();
  const place = page.getByRole('status');
  await page.keyboard.press('ArrowRight');
  const start = await place.innerText();
  expect(start).toMatch(/, column \d+, row \d+$/);
  await page.keyboard.press('ArrowRight');
  await expect(place).not.toHaveText(start);
  const ground = await place.innerText();
  await page.keyboard.press('Enter');
  await expect(place).toContainText('Rock, ');
  await page.keyboard.press('Control+z');
  await expect(place).toHaveText(ground);

  // A line, drawn while the brush moves.
  await page.keyboard.down('Shift');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.up('Shift');
  await expect(place).toContainText('Rock, ');
  await page.keyboard.press('ArrowUp');
  await expect(place).toContainText('Rock, ');
  await page.keyboard.press('Control+z');
  await expect(place).not.toContainText('Rock, ');

  await page.keyboard.press('Escape');
  await expect(button(page, 'Rock')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Brushes' })).toBeHidden();
  await expect(button(page, 'Brushes')).toBeFocused();
});

test('fire spreads until it rains, nothing flashes, and the log leads there', async ({ page }) => {
  await openKnown(page);
  await button(page, 'Play').click();
  await button(page, 'Brushes').click();
  await button(page, 'Drought').click();
  await expect(button(page, 'Drought')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Fire').click();
  await button(page, 'Large').click();
  for (const x of [300, 640, 980]) await map(page).click({ position: { x, y: 350 } });
  await button(page, '5×').click();
  await page.waitForTimeout(2500);

  // No more than a quarter of any part of the screen may get clearly brighter or darker at once.
  const flash = await map(page).evaluate(async (canvas: HTMLCanvasElement) => {
    const small = document.createElement('canvas');
    small.width = 160;
    small.height = 100;
    const context = small.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No canvas');
    const light = (value: number) => (value / 255) ** 2.2;
    let before: number[] = [];
    let most = 0;
    for (let i = 0; i < 25; i++) {
      await new Promise((done) => setTimeout(done, 80));
      await new Promise(requestAnimationFrame);
      context.drawImage(canvas, 0, 0, 160, 100);
      const { data } = context.getImageData(0, 0, 160, 100);
      const now = Array.from(
        { length: 16_000 },
        (_, index) =>
          0.2126 * light(data[index * 4] ?? 0) +
          0.7152 * light(data[index * 4 + 1] ?? 0) +
          0.0722 * light(data[index * 4 + 2] ?? 0),
      );
      const parts = new Array<number>(16).fill(0);
      before.forEach((value, index) => {
        if (Math.abs(value - (now[index] ?? 0)) < 0.1) return;
        const part = Math.floor((index % 160) / 40) + Math.floor(index / 160 / 25) * 4;
        parts[part] = (parts[part] ?? 0) + 1 / 1000;
      });
      if (before.length > 0) most = Math.max(most, ...parts);
      before = now;
    }
    return most;
  });
  expect(flash).toBeLessThan(0.25);

  await button(page, 'Rain').click();
  await expect(button(page, 'Rain')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Drought')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'World log').click();
  const log = page.getByRole('region', { name: 'World log' });
  await expect(log.getByRole('button', { name: /The fire is out/ })).toBeVisible();
  await expect(log.getByText('It started to rain.')).toBeVisible();
  await button(page, 'Pause').click();
  await button(page, 'Fire').click();
  const before = await look(page);
  await log.getByRole('button', { name: /A fire broke out/ }).click();
  expect(await look(page)).not.toBe(before);
  await button(page, 'Close the log').click();
  await expect(log).toBeHidden();
  await expect(button(page, 'World log')).toBeFocused();
});

test('a world goes on after a reload, with the names that were given', async ({ page }) => {
  await openKnown(page);
  await button(page, 'Follow the next animal').click();
  const heading = card(page).getByRole('heading');
  const first = await heading.innerText();
  const field = card(page).getByRole('textbox', { name: 'Its name' });

  // Escape only leaves the field.
  await button(page, 'Rename').click();
  await expect(field).toBeFocused();
  await page.keyboard.type('Wrong');
  await page.keyboard.press('Escape');
  await expect(heading).toHaveText(first);
  await expect(button(page, 'Rename')).toBeFocused();

  // A stroke, to see whether Ctrl+Z in the field leaves it alone.
  await button(page, 'Brushes').click();
  await button(page, 'Add a wolf').click();
  const wolves = page.getByLabel('Population', { exact: true }).getByRole('definition').nth(3);
  const count = Number(await wolves.innerText());
  await map(page).click({ position: { x: 640, y: 360 } });
  await map(page).click({ position: { x: 660, y: 330 } });
  await map(page).click({ position: { x: 610, y: 390 } });
  const more = count + 3;
  await expect(wolves).toHaveText(String(more));
  await button(page, 'Brushes').click();
  await button(page, 'Rename').click();
  await page.keyboard.type('Zz <b>Şeker</b>');
  await page.keyboard.press('Control+z');
  await expect(wolves).toHaveText(String(more));
  await field.fill('<b>Şeker</b> n');
  await page.keyboard.press('Enter');
  await expect(heading).toHaveText('<b>Şeker</b> n');

  // With Caps Lock, the key is a capital letter.
  const undo = () =>
    map(page).evaluate((canvas) => {
      canvas.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Z', ctrlKey: true, bubbles: true }),
      );
    });
  await undo();
  await expect(wolves).toHaveText(String(more - 1));

  // Leaving the field saves the name, which also saves the world.
  await button(page, 'Rename').click();
  await field.fill('Bal');
  await map(page).click({ position: { x: 640, y: 600 } });
  await page.waitForTimeout(500);
  const population = page.getByLabel('Population', { exact: true });
  const counts = await population.innerText();
  // Then it is still paused after a reload.
  await page.reload();
  await expect(button(page, 'Play')).toBeVisible();
  await expect.poll(() => population.innerText()).toBe(counts);
  await button(page, 'Follow the next animal').click();
  await expect(heading).toHaveText('Bal');
  await expect(page.getByRole('alert')).toBeHidden();
});

test('worlds can be saved to a file and opened again, but not from a wrong one', async ({
  page,
}) => {
  await open(page);
  await button(page, 'Settings of nature').click();
  const growth = page.getByRole('slider', { name: 'Plants' });
  await growth.focus();
  await page.keyboard.press('End');
  await expect(growth).toHaveAttribute('aria-valuetext', '200%');
  await expect(growth).toBeFocused();
  await page.getByRole('checkbox', { name: 'Species that died out come back' }).uncheck();
  await button(page, 'Pause').click();

  await button(page, 'Worlds').click();
  await saved(page, 'Lakeside').getByRole('button', { name: 'Rename' }).click();
  await page.keyboard.type('My: lake?');
  await page.keyboard.press('Enter');
  const mine = saved(page, 'My: lake?');
  await expect(mine).toBeVisible();
  const downloading = page.waitForEvent('download');
  await mine.getByRole('button', { name: 'Download as a file' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^My-[ _]lake-\.minik-dunya\.json$/);
  const text = await readFile(await download.path(), 'utf8');

  const file = page.getByTestId('file');
  const upload = (content: string) =>
    file.setInputFiles({
      name: 'world.json',
      mimeType: 'application/json',
      buffer: Buffer.from(content),
    });
  const alert = worlds(page).getByRole('alert');
  for (const [content, message] of [
    ['{"format":"minik-dunya"}', 'damaged'],
    [text.replace('"growth":200', '"growth":201'), 'damaged'],
    [text.replace('"version":1', '"version":2'), 'newer version'],
    [text + ' '.repeat(3_000_000), 'too large'],
  ] as const) {
    await upload(content);
    await expect(alert).toContainText(message);
    await expect(worlds(page).getByRole('listitem', { name: 'My: lake?' })).toHaveCount(1);
  }

  await worlds(page).getByRole('button', { name: 'Islands' }).click();
  await expect(worlds(page)).toBeHidden();
  await expect(growth).toHaveAttribute('aria-valuetext', '100%');
  await button(page, 'Worlds').click();
  await upload(text);
  await expect(worlds(page)).toBeHidden();
  await expect(growth).toHaveAttribute('aria-valuetext', '200%');
  await expect(
    page.getByRole('checkbox', { name: 'Species that died out come back' }),
  ).not.toBeChecked();

  // Now it is there twice. The other one can go.
  await button(page, 'Worlds').click();
  await expect(worlds(page).getByRole('listitem', { name: 'My: lake?' })).toHaveCount(2);
  const other = worlds(page)
    .getByRole('listitem', { name: 'My: lake?' })
    .filter({ has: page.getByRole('button', { name: 'Delete' }) });
  await other.getByRole('button', { name: 'Delete' }).click();
  await other.getByRole('button', { name: 'Keep it' }).click();
  await expect(other.getByRole('button', { name: 'Delete' })).toBeFocused();
  await other.getByRole('button', { name: 'Delete' }).click();
  await other.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(worlds(page).getByRole('listitem', { name: 'My: lake?' })).toHaveCount(1);
});

test('a link starts the same world elsewhere, and leaves the own worlds alone', async ({
  page,
  browser,
}) => {
  await open(page);
  await button(page, 'Pause').click();
  await button(page, 'Brushes').click();
  await button(page, 'Rock').click();
  await button(page, 'Large').click();
  await map(page).click({ position: { x: 640, y: 360 } });
  await button(page, 'Worlds').click();
  await saved(page, 'Lakeside').getByRole('button', { name: 'Link' }).click();
  const address = worlds(page).getByRole('textbox', { name: 'Address of the link' });
  await expect(address).toHaveValue(/#world=/);
  const link = await address.inputValue();
  await worlds(page).getByRole('checkbox', { name: 'Use the map as it is now' }).check();
  await expect(address).not.toHaveValue(link);
  const drawn = await address.inputValue();
  await button(page, 'Copy').click();
  await expect(worlds(page).getByRole('status')).not.toBeEmpty();

  const context = await browser.newContext({ locale: 'en-GB', reducedMotion: 'reduce' });
  const elsewhere = await context.newPage();
  await elsewhere.goto(link);
  await expect(elsewhere.getByRole('status').first()).toContainText('The shared world is open');
  expect(elsewhere.url()).not.toContain('#');
  await expect(
    elsewhere.getByLabel('Population', { exact: true }).getByRole('definition'),
  ).toHaveText(['90', '24', '8', '6']);
  const start = await look(elsewhere);
  // The same page is used again, with another link and with a broken one.
  await elsewhere.evaluate((next) => {
    window.location.href = next;
  }, drawn);
  await expect.poll(() => look(elsewhere)).not.toBe(start);
  const before = await look(elsewhere);
  await elsewhere.goto(link.replace('#world=1.', '#world=1.x'));
  await expect(elsewhere.getByRole('alert')).toContainText('damaged');
  expect(await look(elsewhere)).toBe(before);
  await elsewhere.goto('about:blank');
  await elsewhere.goto(link.replace('#world=1.', '#world=2.'));
  await expect(elsewhere.getByRole('alert')).toContainText('newer version');
  await context.close();
});

test('two tabs do not write over each other', async ({ page, context }) => {
  await open(page);
  await page.waitForTimeout(500);
  const other = await context.newPage();
  await open(other);
  await expect(other.getByRole('status').first()).toContainText('open in another tab');
  await button(other, 'Worlds').click();
  await saved(other, 'Lakeside').getByRole('button', { name: 'Lakeside' }).click();
  await expect(worlds(other).getByRole('alert')).toContainText('open in another tab');
  await page.close();
  // It takes a moment until the browser knows that the other tab is gone.
  await expect(async () => {
    await saved(other, 'Lakeside')
      .getByRole('button', { name: 'Lakeside' })
      .click({ timeout: 1000 });
    await expect(worlds(other)).toBeHidden({ timeout: 1000 });
  }).toPass();
});

test('the chart shows the past, with the mouse and with the keyboard', async ({ page }) => {
  await open(page);
  await button(page, '5×').click();
  await button(page, 'Population chart').click();
  const chart = page.getByRole('region', { name: 'Population chart' });
  const time = chart.getByRole('slider', { name: 'Time' });
  await expect(time).toHaveAttribute('max', /^([4-9]|\d\d)$/, { timeout: 15_000 });
  await button(page, 'Pause').click();
  await expect(time).toHaveAttribute(
    'aria-valuetext',
    /^Now, Rabbit \d+, Deer \d+, Fox \d+, Wolf \d+$/,
  );
  await time.focus();
  await page.keyboard.press('Home');
  await expect(time).toHaveAttribute('aria-valuetext', 'Year 1, Rabbit 90, Deer 24, Fox 8, Wolf 6');
  await page.keyboard.press('End');
  await expect(time).toHaveAttribute('aria-valuetext', /^Now/);

  const box = await time.locator('..').boundingBox();
  if (!box) throw new Error('The chart is not there');
  await page.mouse.move(box.x + 1, box.y + 20);
  await expect(chart.getByText('Year 1', { exact: true })).toBeVisible();
  await expect(chart.getByText('90', { exact: true }).first()).toBeVisible();
  await page.mouse.move(box.x + 20, box.y - 200);
  await expect(chart.getByText('Now', { exact: true }).first()).toBeVisible();
  await chart.getByText('Summary table').click();
  await expect(chart.getByRole('row', { name: /^Deer 24 / })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chart).toBeHidden();
  await expect(button(page, 'Population chart')).toBeFocused();
});

test('a world starts paused for those who prefer less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(button(page, 'Play')).toBeVisible();
  const still = await look(page);
  expect(await look(page)).toBe(still);
});

test.describe('with two fingers', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 640 } });
  test('the map zooms', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can be told to use several fingers.');
    await openKnown(page);
    const before = await look(page);
    const session = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', distance: number) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [
                { x: 180 - distance, y: 320, id: 1 },
                { x: 180 + distance, y: 320, id: 2 },
              ],
      });
    await touch('touchStart', 30);
    for (let distance = 35; distance <= 100; distance += 5) await touch('touchMove', distance);
    await touch('touchEnd', 0);
    expect(await look(page)).not.toBe(before);
    await expect(card(page)).toBeHidden();

    // Also with a brush, which then does not paint. A tap does.
    await button(page, 'Brushes').click();
    await button(page, 'Sand').click();
    await touch('touchStart', 60);
    for (let distance = 55; distance >= 20; distance -= 5) await touch('touchMove', distance);
    await touch('touchEnd', 0);
    await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
    await page.touchscreen.tap(180, 250);
    await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'false');
  });
});

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['a narrow phone', { width: 360, height: 640 }],
] as const) {
  test(`it is accessible and fits on ${name}, in both languages`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    await button(page, 'Follow the next animal').click();
    await button(page, 'Pause').click();
    const check = async () => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      expect(violations).toEqual([]);
      const outside = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            'button, select, input, output, svg, h1, h2, h3, p, dd, td, th',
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
    };
    for (const [
      language,
      help,
      close,
      worldsName,
      brushes,
      rain,
      log,
      settings,
      chart,
      table,
      link,
    ] of [
      [
        'en',
        'Help',
        'Close',
        'Worlds',
        'Brushes',
        'Rain',
        'World log',
        'Settings of nature',
        'Population chart',
        'Summary table',
        'Link',
      ],
      [
        'tr',
        'Yardım',
        'Kapat',
        'Dünyalar',
        'Fırçalar',
        'Yağmur',
        'Dünya günlüğü',
        'Doğa ayarları',
        'Nüfus grafiği',
        'Özet tablo',
        'Bağlantı',
      ],
    ] as const) {
      await page.getByRole('combobox').selectOption(language);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await check();
      await button(page, help).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await check();
      await button(page, close).click();
      await expect(page.getByRole('dialog')).toBeHidden();
      await button(page, worldsName).click();
      await expect(page.getByRole('dialog').getByRole('listitem').first()).toBeVisible();
      await check();
      await button(page, link).click();
      await page.getByTestId('file').setInputFiles({
        name: 'wrong.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{}'),
      });
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
      await check();
      await button(page, close).click();
      await expect(page.getByRole('dialog')).toBeHidden();
      await button(page, brushes).click();
      await button(page, rain).click();
      await expect(button(page, rain)).toHaveAttribute('aria-pressed', 'true');
      await check();
      await button(page, rain).click();
      await expect(button(page, rain)).toHaveAttribute('aria-pressed', 'false');
      await button(page, brushes).click();
      await button(page, log).click();
      await expect(page.getByRole('region', { name: log })).toBeVisible();
      await check();
      await button(page, log).click();
      await button(page, settings).click();
      await check();
      await button(page, settings).click();
      await button(page, chart).click();
      await check();
      await page.getByText(table).click();
      await check();
      await button(page, chart).click();
    }
  });
}
