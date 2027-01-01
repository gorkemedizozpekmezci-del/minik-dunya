import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import { writeLink } from '../src/share/link.ts';
import { GOLDEN } from '../src/sim/golden.ts';
import {
  SPECIES,
  Terrain,
  applyAction,
  createWorld,
  forSpecies,
  stepWorld,
  takeSnapshot,
  type Species,
  type World,
  type WorldSetup,
} from '../src/sim/index.ts';
import { newSave, toSaveData } from '../src/share/save.ts';
import { readyWorld } from '../src/worlds/index.ts';

const map = (page: Page) => page.getByRole('application', { name: 'Map' });
const card = (page: Page) => page.getByRole('region', { name: 'The animal you follow' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const worlds = (page: Page) => page.getByRole('dialog', { name: 'Worlds' });
/** A world in the list. */
const saved = (page: Page, name: string) =>
  worlds(page).getByRole('listitem', { name, exact: true });

/** Several browsers that start at the same time keep a small computer busy for a while. */
const expectReady = (page: Page) =>
  expect(page.getByText('Getting the world ready…')).toBeHidden({ timeout: 20_000 });

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expectReady(page);
}

/**
 * A new world begins differently every time. This one is always the same and starts paused, so that a
 * click always meets the same land: nobody can put a wolf into a lake.
 */
async function openKnown(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/${await writeLink(readyWorld('lakeside', 7))}`);
  await expectReady(page);
  await button(page, 'Close the message').click();
}

/** What is on the map at this moment, without the controls. */
const glance = async (page: Page) =>
  (
    await map(page).screenshot({ style: 'main > :not([role=application]) { visibility: hidden }' })
  ).toString('base64');

/** Who draws the map: `swift` with the graphics card, or `plain` without it. */
const painter = (page: Page) => map(page).locator('canvas');

/** Some computers that run these tests have no graphics card. There the map is always plain. */
async function needCard(page: Page): Promise<void> {
  const drawn = await painter(page).getAttribute('data-painter');
  test.skip(drawn !== 'swift', 'There is no graphics card here.');
}

/**
 * Which share of the pixels of two images is clearly different, in percent, or clearly brighter in
 * the first one.
 */
const difference = (page: Page, one: string, other: string, only?: 'brighter') =>
  page.evaluate(
    async ([only, ...images]) => {
      const [a, b] = await Promise.all(
        images.map(async (image) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${image}`;
          await picture.decode();
          const canvas = document.createElement('canvas');
          canvas.width = picture.width;
          canvas.height = picture.height;
          const context = canvas.getContext('2d');
          context?.drawImage(picture, 0, 0);
          return context?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
        }),
      );
      if (!a?.length || a.length !== b?.length) throw new Error('These cannot be compared');
      let count = 0;
      for (let at = 0; at < a.length; at += 4) {
        const apart = [0, 1, 2].map((part) => (a[at + part] ?? 0) - (b[at + part] ?? 0));
        if (Math.max(...(only ? apart : apart.map(Math.abs))) > 24) count++;
      }
      return (count / (a.length / 4)) * 100;
    },
    [only ?? '', one, other],
  );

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

/**
 * The largest share of any part of the map that gets clearly brighter at once, or clearly darker.
 * An animal that moves does both: it covers one place and leaves another. Images that are far apart
 * tell nothing about flashes, because a slow change looks like a sudden one between them.
 */
const strongestFlash = (page: Page) =>
  painter(page).evaluate(async (canvas: HTMLCanvasElement) => {
    const small = document.createElement('canvas');
    small.width = 160;
    small.height = 100;
    const context = small.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No canvas');
    const light = (value: number) => (value / 255) ** 2.2;
    let before: number[] = [];
    let most = 0;
    let last = 0;
    let compared = 0;
    const end = performance.now() + 15_000;
    while (compared < 24) {
      if (performance.now() > end) throw new Error('Too slow to see a flash');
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
      // First what gets brighter, then what gets darker.
      const parts = new Array<number>(32).fill(0);
      before.forEach((value, index) => {
        const change = (now[index] ?? 0) - value;
        if (Math.abs(change) < 0.1) return;
        const part =
          (change > 0 ? 0 : 16) + Math.floor((index % 160) / 40) + Math.floor(index / 160 / 25) * 4;
        parts[part] = (parts[part] ?? 0) + 1 / 1000;
      });
      const time = performance.now();
      if (before.length > 0 && time - last < 300) {
        most = Math.max(most, ...parts);
        compared++;
      }
      last = time;
      before = now;
    }
    return most;
  });

/** Ticks of a day at 1x, and of a year. */
const [DAY, YEAR] = [1200, 9600];
const [SUMMER, WINTER] = [YEAR / 4, (YEAR * 3) / 4];

/** Opens a paused world as it is at some time, from a file. It has `lived` for some ticks. */
async function openAt(
  page: Page,
  tick: number,
  setup = readyWorld('lakeside', 7),
  lived = 600,
): Promise<void> {
  const world = createWorld(setup);
  world.tick = Math.max(0, tick - lived);
  while (world.tick < tick) stepWorld(world);
  await openSave(page, world, setup, tick);
}

/** Opens a paused world from a file, as it is now. */
async function openSave(page: Page, world: World, setup: WorldSetup, tick: number): Promise<void> {
  const save = newSave('Later', setup);
  const samples = Math.floor(tick / 50) + 1;
  const counts = forSpecies((species) => new Array<number>(samples).fill(setup.animals[species]));
  const history = { interval: 50, counts };
  const data = toSaveData({ ...save, world: takeSnapshot(world), history });
  await openKnown(page);
  await button(page, 'Worlds').click();
  await page.getByTestId('file').setInputFiles({
    name: 'later.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(worlds(page)).toBeHidden();
}

/** Shows the brushes for the ground, for animals or for the weather. */
async function openBrushes(
  page: Page,
  group: 'Ground' | 'Animals' | 'Forces of nature',
): Promise<void> {
  if (await page.getByRole('region', { name: 'Brushes' }).isHidden()) {
    await button(page, 'Brushes').click();
  }
  await button(page, group).click();
}

/** How many there are of the species, in the order of the list. */
const counts = (page: Page) =>
  page.getByLabel('Population', { exact: true }).getByRole('definition');
const countOf = (page: Page, species: Species) => counts(page).nth(SPECIES.indexOf(species));
const texts = (animals: Partial<Record<Species, number>>) =>
  SPECIES.map((species) => String(animals[species] ?? 0));

/** Clouds take away the shadows that only the graphics card draws. */
async function letItRain(page: Page): Promise<void> {
  await openBrushes(page, 'Forces of nature');
  await button(page, 'Rain').click();
  await expect(page.getByLabel('Season and weather')).toContainText('Rain');
  await button(page, 'Brushes').click();
}

const sky = (page: Page) => page.getByLabel('Season and weather').getByRole('definition');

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
  const hold = async (key: string) => {
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await page.keyboard.up(key);
    return look(page);
  };
  // At the left edge of the map, only the other way is left.
  let there = await hold('ArrowLeft');
  await expect(track).toHaveAttribute('aria-pressed', 'false');
  if (there === here) there = await hold('ArrowRight');
  expect(there).not.toBe(here);
  await page.keyboard.press('+');
  expect(await look(page)).not.toBe(there);

  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
});

test('another world can be chosen', async ({ page }) => {
  await open(page);
  await expect(counts(page).first()).not.toHaveText('0');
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
  await expect(counts(page)).toHaveText(texts({}));
  expect(await glance(page)).not.toBe(before);
  await expect(map(page)).toBeFocused();

  // Rabbits are the first to come.
  await button(page, '5×').click();
  await expect(counts(page).first()).not.toHaveText('0', { timeout: 15_000 });

  // The largest map after a smaller one.
  await button(page, 'Worlds').click();
  await dialog.getByRole('button', { name: 'Islands' }).click();
  await expect(countOf(page, 'wolf')).not.toHaveText('0');
  await expectMotion(page);
});

test('brushes change the world, and an undo takes it back', async ({ page }) => {
  await openKnown(page);
  const before = await look(page);
  const wolves = countOf(page, 'wolf');
  const count = Number(await wolves.innerText());

  await openBrushes(page, 'Ground');
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
  await button(page, 'Sand').click();
  // On the meadow. Fish would have to make room, and stay where they went.
  await page.mouse.move(800, 440);
  await page.mouse.down();
  await page.mouse.move(1060, 620, { steps: 3 });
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

  await openBrushes(page, 'Animals');
  await button(page, 'Add a wolf').click();
  await map(page).click({ position: { x: 850, y: 480 } });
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
  await map(page).click({ position: { x: 850, y: 480 } });
  await expect(wolves).not.toHaveText(String(count + 1));
  await button(page, 'Undo').click();
  await expect(wolves).toHaveText(String(count + 1));
  await page.keyboard.press('Control+z');
  await expect(wolves).toHaveText(String(count));
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
});

test('brushes work with the keyboard', async ({ page }) => {
  await openKnown(page);
  await openBrushes(page, 'Ground');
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
  await openBrushes(page, 'Forces of nature');
  await button(page, 'Drought').click();
  await expect(button(page, 'Drought')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Fire').click();
  await button(page, 'Large').click();
  for (const x of [300, 640, 980]) await map(page).click({ position: { x, y: 350 } });
  await button(page, '5×').click();
  await page.waitForTimeout(2500);

  expect(await strongestFlash(page)).toBeLessThan(0.25);

  await button(page, 'Rain').click();
  await expect(button(page, 'Rain')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Drought')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'World log').click();
  const log = page.getByRole('region', { name: 'World log' });
  // Rain needs up to 250 ticks for it, which are five seconds.
  await expect(log.getByRole('button', { name: /The fire is out/ })).toBeVisible({
    timeout: 20_000,
  });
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
  await openBrushes(page, 'Animals');
  await button(page, 'Add a wolf').click();
  const wolves = countOf(page, 'wolf');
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
  await button(page, 'Settings').click();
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
    [text.replace('"version":3', '"version":4'), 'newer version'],
    [text + ' '.repeat(5_000_000), 'too large'],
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
  await openBrushes(page, 'Ground');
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
  await expect(counts(elsewhere)).toHaveText(texts(readyWorld('lakes', 1).animals));
  const start = await look(elsewhere);
  // The same page is used again, with another link and with a broken one.
  await elsewhere.evaluate((next) => {
    window.location.href = next;
  }, drawn);
  await expect.poll(() => look(elsewhere)).not.toBe(start);
  const before = await look(elsewhere);
  await elsewhere.goto(link.replace('#world=3.', '#world=3.x'));
  await expect(elsewhere.getByRole('alert')).toContainText('damaged');
  expect(await look(elsewhere)).toBe(before);
  await elsewhere.goto('about:blank');
  await elsewhere.goto(link.replace('#world=3.', '#world=4.'));
  await expect(elsewhere.getByRole('alert')).toContainText('newer version');
  await context.close();
});

test('worlds of version 1 come along once', async ({ page }) => {
  const example = (name: string) => readFile(`src/share/v1/${name}.json`, 'utf8');
  const rows = await example('rows');
  // The database of version 1, before the page has ever been opened with this version.
  await page.route('**/before', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Before</title>' }),
  );
  await page.goto('/before');
  await page.evaluate(
    (text) =>
      new Promise<void>((done, fail) => {
        const request = indexedDB.open('minik-dunya', 1);
        request.onerror = () => {
          fail(new Error('No database'));
        };
        request.onupgradeneeded = () => {
          const { result } = request;
          const store = result.createObjectStore('worlds', { keyPath: 'id', autoIncrement: true });
          for (const row of JSON.parse(text) as object[]) store.put(row);
        };
        request.onsuccess = () => {
          request.result.close();
          done();
        };
      }),
    rows,
  );
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.getByRole('status').first()).toContainText('Your worlds have come along');
  await button(page, 'Worlds').click();
  await expect(saved(page, 'Forest')).toContainText('Open now');
  await saved(page, 'Bizim göl').getByRole('button', { name: 'Bizim göl' }).click();
  await expect(worlds(page)).toBeHidden();
  await expect(counts(page)).toHaveText(texts({ rabbit: 202, deer: 32, fox: 14, wolf: 10 }));
  await button(page, 'Follow the next animal').click();
  await expect(card(page).getByRole('heading')).toHaveText('Şeker 🐰');
  await button(page, 'Worlds').click();
  const islands = saved(page, 'Islands').filter({ has: page.getByTitle('Delete') });
  await islands.getByRole('button', { name: 'Delete' }).click();
  await islands.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(islands).toHaveCount(0);
  await page.reload();
  await expectReady(page);
  await button(page, 'Worlds').click();
  await expect(saved(page, 'Bizim göl')).toContainText('Open now');
  await expect(islands).toHaveCount(0);

  // A file and a link from back then can be opened too.
  await page.getByTestId('file').setInputFiles('src/share/v1/file.json');
  await expect(worlds(page)).toBeHidden();
  const { start } = JSON.parse(await example('links')) as { start: string };
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, start);
  await expect(page.getByRole('status').first()).toContainText('from the first version');
  expect(errors).toEqual([]);
});

test('the largest world runs, can be drawn on, and has a short link', async ({ page }) => {
  // It starts paused, so that nobody is born before the first look.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/${await writeLink(readyWorld('wilderness', 7))}`);
  await expect(counts(page)).toHaveText(texts(readyWorld('wilderness', 7).animals), {
    timeout: 20_000,
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await button(page, 'Play').click();
  await expectMotion(page);
  await button(page, 'Pause').click();
  await button(page, 'Zoom out').click();
  const before = await look(page);
  await openBrushes(page, 'Ground');
  await button(page, 'Sand').click();
  await button(page, 'Large').click();
  await map(page).click({ position: { x: 640, y: 360 } });
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'false');
  expect(await look(page)).not.toBe(before);
  await button(page, 'Undo').click();
  await button(page, 'Brushes').click();
  expect(await look(page)).toBe(before);
  await button(page, 'Worlds').click();
  await saved(page, 'Shared world').getByRole('button', { name: 'Link' }).click();
  const address = worlds(page).getByRole('textbox', { name: 'Address of the link' });
  await expect(address).toHaveValue(/#world=3\.wilderness\.[\w.-]{1,80}$/);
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
    // The world may have come after the last look.
    if (await worlds(other).isVisible()) {
      await saved(other, 'Lakeside')
        .getByRole('button', { name: 'Lakeside' })
        .click({ timeout: 1000 });
    }
    await expect(worlds(other)).toBeHidden({ timeout: 1000 });
  }).toPass();
});

test('a flock is one animal, wherever it is counted', async ({ page }) => {
  const setup = readyWorld('lakeside', 7);
  const animals = { ...forSpecies(() => 0), fish: 3 };
  const quiet = { ...setup, animals, settings: { ...setup.settings, arrivals: 0 } };
  await openAt(page, 300, quiet, 40);
  // Three shoals of four fish each, or one more if one of them has split.
  await expect(countOf(page, 'fish')).toHaveText(/^[3-6]$/);
  await button(page, 'Follow the next animal').click();
  await expect(card(page)).toContainText('Shoal of fish');
  await expect(card(page).getByTestId('family')).toContainText('It counts as one animal.');
  // Fish are never thirsty.
  await expect(card(page).getByText('Food', { exact: true })).toBeVisible();
  await expect(card(page).getByText('Water', { exact: true })).toBeHidden();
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
    /^Now, Rabbit \d+, Squirrel \d+, Deer \d+, Wild boar \d+, Fox \d+, Wolf \d+, Bear \d+$/,
  );
  await time.focus();
  await page.keyboard.press('Home');
  await expect(time).toHaveAttribute(
    'aria-valuetext',
    'Spring, year 1, Rabbit 136, Squirrel 36, Deer 38, Wild boar 18, Fox 14, Wolf 10, Bear 7',
  );
  await page.keyboard.press('End');
  await expect(time).toHaveAttribute('aria-valuetext', /^Now/);

  const box = await time.locator('..').boundingBox();
  if (!box) throw new Error('The chart is not there');
  await page.mouse.move(box.x + 1, box.y + 20);
  await expect(chart.getByText('Spring, year 1', { exact: true })).toBeVisible();
  await expect(chart.getByText('136', { exact: true }).first()).toBeVisible();
  await page.mouse.move(box.x + 20, box.y - 200);
  await expect(chart.getByText('Now', { exact: true }).first()).toBeVisible();
  for (const [group, species] of [
    ['Air', 'Flock of songbirds 22, Hawk 7, Owl 7'],
    ['Water', 'Shoal of fish 26, Duck 16, Frog 18'],
  ] as const) {
    await button(page, group).click();
    await time.focus();
    await page.keyboard.press('Home');
    await expect(time).toHaveAttribute('aria-valuetext', `Spring, year 1, ${species}`);
    await expect(chart.getByText('counts as one.')).toBeVisible();
  }
  await button(page, 'Land').click();
  await expect(chart.getByText('counts as one.')).toBeHidden();
  // The table has all of them.
  await chart.getByText('Summary table').click();
  await expect(chart.getByRole('row')).toHaveCount(1 + SPECIES.length);
  await expect(chart.getByRole('row', { name: /^Deer 38 / })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chart).toBeHidden();
  await expect(button(page, 'Population chart')).toBeFocused();
});

test('the simple view shows the same map, and is remembered', async ({ page }) => {
  await openKnown(page);
  await needCard(page);
  await button(page, 'Settings').click();
  const simple = page.getByRole('checkbox', { name: 'Simple view' });
  /** Draws the same moment in both ways. */
  const both = async () => {
    await simple.uncheck();
    await expect(painter(page)).toHaveAttribute('data-painter', 'swift');
    const swift = await look(page);
    await simple.check();
    await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
    return [swift, await look(page)] as const;
  };
  const compare = async () => difference(page, ...(await both()));
  // The sun only makes a difference with the graphics card: there are shadows, and nothing else.
  const sunny = await both();
  expect(await difference(page, ...sunny)).toBeGreaterThan(0.1);
  expect(await difference(page, ...sunny)).toBeLessThan(5);
  expect(await difference(page, ...sunny, 'brighter')).toBeLessThan(0.1);

  await letItRain(page);
  expect(await compare()).toBeLessThan(0.1);
  // With a ring around an animal, and as close as it gets.
  await button(page, 'Follow the next animal').click();
  for (let i = 0; i < 4; i++) await button(page, 'Zoom in').click();
  expect(await compare()).toBeLessThan(0.5);
  // The whole map, where many pixels of the art share one of the screen.
  for (let i = 0; i < 8; i++) await button(page, 'Zoom out').click();
  expect(await compare()).toBeLessThan(12);

  await page.reload();
  await expectReady(page);
  await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
});

test('the map goes on when the graphics card is taken away', async ({ page }) => {
  await openKnown(page);
  await needCard(page);
  await letItRain(page);
  const before = await look(page);
  const card = await painter(page).evaluateHandle((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('It cannot be taken away');
    return extension;
  });
  await button(page, 'Settings').click();
  await card.evaluate((extension) => {
    extension.loseContext();
  });
  await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
  expect(await difference(page, before, await look(page))).toBeLessThan(0.1);
  await expect(page.getByText('The graphics card cannot be used')).toBeVisible();

  await card.evaluate((extension) => {
    extension.restoreContext();
  });
  await expect(painter(page)).toHaveAttribute('data-painter', 'swift');
  await expect(page.getByText('The graphics card cannot be used')).toBeHidden();
  expect(await difference(page, before, await look(page))).toBeLessThan(0.1);
  await button(page, 'Play').click();
  await expectMotion(page);
});

test('the map is also drawn where there is no graphics card at all', async ({ page }) => {
  await page.addInitScript(() => {
    const canvas = HTMLCanvasElement.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is always called on a canvas.
    canvas.getContext = new Proxy(canvas.getContext, {
      apply: (target, canvas, options) =>
        options[0] === 'webgl2' ? null : (Reflect.apply(target, canvas, options) as unknown),
    });
  });
  await open(page);
  await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
  await expectMotion(page);
  await button(page, 'Settings').click();
  const simple = page.getByRole('checkbox', { name: 'Simple view' });
  await expect(simple).toBeChecked();
  await expect(simple).toHaveAttribute('aria-disabled', 'true');
});

test('the map is drawn without a graphics card that is too small for the animals', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const context = WebGL2RenderingContext.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is always called on a context.
    context.getParameter = new Proxy(context.getParameter, {
      apply: (target, gl: WebGL2RenderingContext, options: [number]) =>
        // Large enough for the map, but not for the drawings.
        options[0] === gl.MAX_TEXTURE_SIZE ? 2000 : (Reflect.apply(target, gl, options) as unknown),
    });
  });
  await open(page);
  await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
  await expectMotion(page);
});

test('winter brings snow and ice, and the nights can be left out', async ({ page }) => {
  // The second night of the winter.
  await openAt(page, WINTER + DAY + 960);
  await expect(sky(page).nth(0)).toHaveText('Winter');
  await expect(sky(page).nth(1)).toHaveText('Night');
  await expect(sky(page).last()).toHaveText(/wind|calm/i);
  const night = await look(page);
  const drawn = await painter(page).getAttribute('data-painter');
  await button(page, 'Settings').click();
  const always = page.getByRole('checkbox', { name: 'Always daytime' });
  await always.check();
  const day = await look(page);
  expect(await difference(page, night, day)).toBeGreaterThan(50);
  // Only the picture has changed.
  await expect(sky(page).nth(1)).toHaveText('Night');
  await always.uncheck();
  expect(await look(page)).toBe(night);

  // Both ways to draw show the same winter.
  if (drawn === 'swift') {
    await page.getByRole('checkbox', { name: 'Simple view' }).check();
    await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
    expect(await difference(page, night, await look(page))).toBeLessThan(0.5);
    await page.getByRole('checkbox', { name: 'Simple view' }).uncheck();
  }
  await always.check();
  await button(page, 'Settings').click();
  await page.reload();
  await expectReady(page);
  expect(await difference(page, day, await look(page))).toBeLessThan(0.5);

  // The brush of the keyboard tells about the ice.
  await openBrushes(page, 'Ground');
  await button(page, 'Rock').click();
  await map(page).focus();
  const place = page.getByRole('status');
  // It goes to the edge of a lake that is frozen there.
  await page.keyboard.press('ArrowRight');
  const [column = 0, row = 0] = ((await place.innerText()).match(/\d+/g) ?? []).map(Number);
  const [right, down] = [27 - column, 16 - row];
  for (let i = 0; i < Math.abs(right); i++) {
    await page.keyboard.press(right > 0 ? 'ArrowRight' : 'ArrowLeft');
  }
  for (let i = 0; i < Math.abs(down); i++) {
    await page.keyboard.press(down > 0 ? 'ArrowDown' : 'ArrowUp');
  }
  await expect(place).toHaveText('Ice, column 27, row 16');
});

test('nothing flashes when it gets dark, and when snow begins to fall', async ({ page }) => {
  await openAt(page, WINTER + 700);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await button(page, '5×').click();
  await button(page, 'Play').click();
  const flashes = [await strongestFlash(page)];
  await openBrushes(page, 'Forces of nature');
  await button(page, 'Snow').click();
  await expect(button(page, 'Snow')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Season and weather')).toContainText('Snow');
  flashes.push(await strongestFlash(page));
  await button(page, 'Rain').click();
  flashes.push(await strongestFlash(page));
  expect(Math.max(...flashes)).toBeLessThan(0.25);
});

/** A summer night on a meadow, with fireflies, in the middle of which some cells burn. */
async function openNight(page: Page, tick = SUMMER + 900): Promise<void> {
  const empty = readyWorld('empty', 7);
  const settings = { ...empty.settings, arrivals: 0, disasters: 0 };
  const terrain = empty.terrain.map(() => Terrain.meadow);
  const setup = { ...empty, settings, terrain };
  const world = createWorld(setup);
  world.tick = tick;
  world.plants.fill(100);
  const middle = Math.floor(world.height / 2) * world.width + Math.floor(world.width / 2);
  const places = [middle];
  applyAction(world, { kind: 'brush', brush: 'fire', size: 1, stroke: 1, places });
  await openSave(page, world, setup, tick);
  await expect(sky(page).nth(0)).toHaveText('Summer');
}

test('the lights of the evening, of fires and of fireflies never flash', async ({ page }) => {
  const flashes: number[] = [];
  // From the golden hour into the night, and out of it again.
  for (const time of [700, 1080]) {
    await openNight(page, SUMMER + time);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await button(page, '5×').click();
    await button(page, 'Play').click();
    flashes.push(await strongestFlash(page));
    await button(page, 'Pause').click();
  }
  // Fires that are lit at night, and go out.
  await openNight(page);
  await openBrushes(page, 'Forces of nature');
  await button(page, 'Fire').click();
  await button(page, 'Play').click();
  await button(page, 'Large').click();
  const lighting = strongestFlash(page);
  await page.waitForTimeout(400);
  for (const x of [420, 640, 860]) await map(page).click({ position: { x, y: 330 } });
  flashes.push(await lighting);
  await button(page, 'Rain').click();
  flashes.push(await strongestFlash(page));
  expect(Math.max(...flashes), flashes.join(' ')).toBeLessThan(0.25);
});

test('the lights of a night stand still for those who prefer less motion', async ({ page }) => {
  await openNight(page);
  /** Which share of the picture shines. */
  const shine = async () => {
    const lit = await look(page);
    return page.evaluate(async (image) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${image}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [picture.width, picture.height];
      const context = canvas.getContext('2d');
      context?.drawImage(picture, 0, 0);
      const { data } = context?.getImageData(0, 0, picture.width, picture.height) ?? { data: [] };
      let warm = 0;
      for (let at = 0; at < data.length; at += 4) {
        if ((data[at] ?? 0) > (data[at + 2] ?? 0) + 60) warm++;
      }
      return (warm / (data.length / 4)) * 100;
    }, lit);
  };
  const calm = await shine();
  expect(calm).toBeGreaterThan(1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForTimeout(300);
  // The same lights for everyone. Only fireflies are somewhere else.
  const lively = await shine();
  expect(Math.abs(lively - calm)).toBeLessThan(calm * 0.5);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button(page, 'Play').click();
  const before = await glance(page);
  await page.waitForTimeout(400);
  expect(await difference(page, before, await glance(page))).toBeLessThan(0.5);
});

/** Counts the pictures of lights on the graphics card, and how large the last one is. */
const watchLamps = (page: Page) =>
  page.addInitScript(() => {
    const lamps = { alive: 0, size: [0, 0] };
    Object.assign(window, { lamps });
    const gl = WebGL2RenderingContext.prototype;
    const watch = (
      name: 'createFramebuffer' | 'deleteFramebuffer' | 'texStorage2D',
      tell: (options: unknown[]) => void,
    ) => {
      const original = Reflect.get(gl, name) as (...options: unknown[]) => unknown;
      const watched = function (this: WebGL2RenderingContext, ...options: unknown[]) {
        tell(options);
        return original.apply(this, options);
      };
      Object.assign(gl, { [name]: watched });
    };
    watch('createFramebuffer', () => lamps.alive++);
    watch('deleteFramebuffer', () => lamps.alive--);
    watch('texStorage2D', ([, , format, width, height]) => {
      if (format === WebGL2RenderingContext.RGBA8) lamps.size = [Number(width), Number(height)];
    });
  });
const lampsOf = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-painter]');
    const { lamps } = window as unknown as { lamps: { alive: number; size: number[] } };
    const gl = canvas?.dataset['painter'] === 'swift' ? canvas.getContext('webgl2') : null;
    const fits = [canvas?.width, canvas?.height].every(
      (side, index) => Math.ceil((side ?? 0) / 4) === lamps.size[index],
    );
    return { alive: lamps.alive, fits, error: gl?.getError() ?? 0 };
  });

test('the lights fit after the window changes and the graphics card comes back, and go in the end', async ({
  page,
  browserName,
}) => {
  await watchLamps(page);
  await openNight(page);
  await needCard(page);
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  const before = await look(page);
  const good = { alive: 1, fits: true, error: 0 };
  expect(await lampsOf(page)).toEqual(good);

  await page.setViewportSize({ width: 901, height: 603 });
  await look(page);
  expect(await lampsOf(page)).toEqual(good);
  if (browserName === 'chromium') {
    // A window that is moved to a sharper screen.
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setDeviceMetricsOverride', {
      ...{ width: 901, height: 603, deviceScaleFactor: 2, mobile: false },
    });
    await expect.poll(() => page.evaluate(() => window.devicePixelRatio)).toBe(2);
    await look(page);
    expect(await lampsOf(page)).toEqual(good);
    await session.send('Emulation.clearDeviceMetricsOverride');
    await session.detach();
  }
  await page.setViewportSize(size);
  expect(await difference(page, before, await look(page))).toBeLessThan(0.1);
  expect(await lampsOf(page)).toEqual(good);

  const card = await painter(page).evaluateHandle((canvas: HTMLCanvasElement) =>
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context'),
  );
  await card.evaluate((extension) => extension?.loseContext());
  await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
  await look(page);
  await card.evaluate((extension) => extension?.restoreContext());
  await expect(painter(page)).toHaveAttribute('data-painter', 'swift');
  expect(await difference(page, before, await look(page))).toBeLessThan(0.1);
  // The one from before was lost together with the card. Nobody has to give it back.
  expect(await lampsOf(page)).toEqual({ ...good, alive: 2 });

  await button(page, 'Settings').click();
  await page.getByRole('checkbox', { name: 'Simple view' }).check();
  await expect(painter(page)).toHaveAttribute('data-painter', 'plain');
  expect((await lampsOf(page)).alive).toBe(1);
});

/** A dry land without any animals, where everything stays as it is. */
const openQuiet = (page: Page, tick = 300, lived = 0) => {
  const setup = readyWorld('empty', 7);
  const settings = { ...setup.settings, arrivals: 0, disasters: 0 };
  return openAt(page, tick, { ...setup, settings }, lived);
};
const disasterBar = (page: Page) => page.getByRole('region', { name: 'Disaster of now' });

test('disasters come when they are called, can be calmed, and an undo repairs the land', async ({
  page,
}) => {
  await openQuiet(page);
  const before = await look(page);
  await expect(disasterBar(page)).toBeHidden();
  await openBrushes(page, 'Forces of nature');
  await button(page, 'Thunderstorm').click();
  await expect(disasterBar(page)).toContainText('There is a thunderstorm');
  await expect(button(page, 'Thunderstorm')).toHaveAttribute('aria-pressed', 'true');
  // There is only one at a time.
  await button(page, 'Flood').click();
  await expect(disasterBar(page)).toContainText('There is a flood');
  await expect(button(page, 'Thunderstorm')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Undo').click();
  await expect(disasterBar(page)).toBeHidden();
  await button(page, 'Blizzard').click();
  await expect(page.getByLabel('Season and weather')).toContainText('Snow');
  await button(page, 'Calm it').click();
  await expect(disasterBar(page)).toBeHidden();
  await expect(map(page)).toBeFocused();
  await expect(page.getByLabel('Season and weather')).not.toContainText('Snow');

  // This one begins where the user wants it, and opens the ground at once.
  await button(page, 'Earthquake').click();
  await expect(page.getByText('Earthquake: click where it should begin.')).toBeVisible();
  await map(page).click({ position: { x: 700, y: 330 } });
  await expect(disasterBar(page)).toContainText('The earth is shaking');
  await button(page, 'Brushes').click();
  expect(await look(page)).not.toBe(before);
  await button(page, 'Show').click();
  await page.keyboard.press('Control+z');
  await expect(disasterBar(page)).toBeHidden();
  await button(page, 'World log').click();
  const log = page.getByRole('region', { name: 'World log' });
  await expect(log.getByRole('button', { name: /There was an earthquake/ })).toBeVisible();
  for (const text of ['A thunderstorm came up.', 'The water is rising.', 'The blizzard is over.']) {
    await expect(log.getByText(text)).toBeVisible();
  }
});

test('no disaster flashes, not even lightning', async ({ page }) => {
  await openQuiet(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openBrushes(page, 'Forces of nature');
  // The whole map, so that no bolt is missed.
  for (let i = 0; i < 4; i++) await button(page, 'Zoom out').click();
  await button(page, '5×').click();
  await button(page, 'Play').click();
  await button(page, 'Thunderstorm').click();
  const flashes = [];
  for (let i = 0; i < 3; i++) flashes.push(await strongestFlash(page));
  await button(page, 'World log').click();
  await button(page, '1×').click();
  await button(page, 'Tornado').click();
  await map(page).click({ position: { x: 500, y: 330 } });
  flashes.push(await strongestFlash(page));
  await button(page, 'Earthquake').click();
  await map(page).click({ position: { x: 500, y: 330 } });
  flashes.push(await strongestFlash(page));
  expect(Math.max(...flashes)).toBeLessThan(0.25);
});

test('disasters are calm for those who prefer less motion', async ({ page }) => {
  // In winter there is snow already, so a blizzard does not change the land.
  await openQuiet(page, WINTER + 1500, 1200);
  await button(page, 'Play').click();
  await openBrushes(page, 'Forces of nature');
  /** How much changes from one moment to the next, at most. */
  const change = async () => {
    const pictures = [];
    for (let i = 0; i < 4; i++) {
      pictures.push(await glance(page));
      await page.waitForTimeout(150);
    }
    const [first = '', ...others] = pictures;
    return Math.max(...(await Promise.all(others.map((other) => difference(page, first, other)))));
  };
  /** Starts it, waits until it is there, and looks. */
  const shake = async () => {
    await button(page, 'Earthquake').click();
    await map(page).click({ position: { x: 640, y: 330 } });
    await button(page, 'Earthquake').click();
    await page.waitForTimeout(1500);
    return change();
  };
  const blow = async () => {
    await button(page, 'Blizzard').click();
    await page.waitForTimeout(4000);
    const changed = await change();
    await button(page, 'Calm it').click();
    return changed;
  };
  const still = [await shake(), await blow()];
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const lively = [await shake(), await blow()];
  // Rocks still move, and cracks still open.
  expect(still[0]).toBeLessThan((lively[0] ?? 0) / 3);
  expect(still[1]).toBeLessThan((lively[1] ?? 0) / 2);
});

/** Keeps in mind which audio contexts there are, and how loud it is. */
const watchSound = (page: Page) =>
  page.addInitScript(() => {
    const contexts: AudioContext[] = [];
    const ears = new Map<BaseAudioContext, AnalyserNode>();
    type Connect = (this: AudioNode, to: AudioNode) => AudioNode;
    const connect = Reflect.get(AudioNode.prototype, 'connect') as Connect;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to === this.context.destination) {
        const ear = this.context.createAnalyser();
        ears.set(this.context, ear);
        connect.call(this, ear);
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.push(this);
      }
    };
    Object.assign(window, {
      soundStates: () => contexts.map(({ state }) => state),
      loudness: () => {
        const ear = ears.get(contexts.at(-1) as AudioContext);
        const wave = new Float32Array(ear?.fftSize ?? 0);
        ear?.getFloatTimeDomainData(wave);
        return Math.max(0, ...wave.map(Math.abs));
      },
    });
  });
type Listening = Window & { soundStates: () => string[]; loudness: () => number };
const soundStates = (page: Page) =>
  page.evaluate(() => (window as unknown as Listening).soundStates());
const loudness = (page: Page) => page.evaluate(() => (window as unknown as Listening).loudness());

test('there is only sound when the user wants it, and it leaves nothing behind', async ({
  page,
}) => {
  const canPlay = await page.evaluate(() => 'AudioContext' in window);
  test.skip(!canPlay, 'The WebKit of Playwright has no sound on Windows. Safari has.');
  await watchSound(page);
  await open(page);
  const sound = button(page, 'Sounds of nature');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await map(page).click();
  expect(await soundStates(page)).toEqual([]);

  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  // Without a device for sound, some browsers wait for one.
  await page.waitForTimeout(3000);
  test.skip((await soundStates(page))[0] === 'suspended', 'Nothing can be heard here.');
  expect(await soundStates(page)).toEqual(['running']);
  await expect.poll(() => loudness(page), { timeout: 20_000 }).toBeGreaterThan(0.0005);
  const volume = page.getByRole('slider', { name: 'Volume' });
  await expect(volume).toHaveValue('60');
  await volume.fill('100');
  for (let look = 0; look < 10; look++) {
    expect(await loudness(page)).toBeLessThan(0.5);
    await page.waitForTimeout(100);
  }
  await volume.fill('0');
  await expect.poll(() => loudness(page)).toBeLessThan(0.0001);
  await volume.fill('40');

  // It rests with the world, and when nobody sees it.
  await button(page, 'Pause').click();
  await expect.poll(() => soundStates(page)).toEqual(['suspended']);
  await button(page, 'Play').click();
  await expect.poll(() => soundStates(page)).toEqual(['running']);
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  await expect.poll(() => soundStates(page)).toEqual(['suspended']);
  await hide(false);
  await expect.poll(() => soundStates(page)).toEqual(['running']);
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.0001);

  await sound.click();
  await expect.poll(() => soundStates(page)).toEqual(['closed']);
  await sound.click();
  await expect.poll(() => soundStates(page)).toEqual(['closed', 'running']);
  // Changed one's mind before it was gone.
  await sound.evaluate(async (button: HTMLButtonElement) => {
    button.click();
    await new Promise((done) => setTimeout(done, 50));
    button.click();
  });
  await page.waitForTimeout(1500);
  expect(await soundStates(page)).toEqual(['closed', 'running']);

  await page.reload();
  await expectReady(page);
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  expect(await soundStates(page)).toEqual([]);
  await button(page, 'Settings').click();
  const settings = page.getByRole('region', { name: 'Settings' });
  await expect(settings.getByRole('slider', { name: 'Volume' })).toHaveValue('40');
  await settings.getByRole('checkbox', { name: 'Sounds of nature' }).check();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
});

test('a browser without sound shows the world all the same', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'AudioContext');
  });
  await open(page);
  const sound = button(page, 'Sounds of nature');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-disabled', 'true');
  await expect(sound).toHaveAttribute('title', 'This browser cannot play sounds.');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Pause').click();
  await button(page, 'Play').click();
  expect(errors).toEqual([]);
});

test('in cinema mode there is only the world, until H or Escape', async ({ page }) => {
  await openKnown(page);
  const exit = button(page, 'Show the controls');
  await map(page).focus();
  await page.keyboard.press('n');
  const name = await card(page).getByRole('heading').innerText();
  await page.keyboard.press('h');
  await expect(exit).toBeVisible();
  for (const gone of ['Settings', 'Play', 'Worlds']) await expect(button(page, gone)).toBeHidden();
  await expect(card(page)).toBeHidden();
  // After a while, the last buttons go away as well. The keyboard brings them back.
  const bar = page.getByRole('group', { name: 'Cinema mode' });
  await expect(bar).toHaveCSS('opacity', '0', { timeout: 10_000 });
  await page.keyboard.press('Tab');
  await expect(bar).toHaveCSS('opacity', '1');
  await expect(button(page, 'Take a photo')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(exit).toBeHidden();
  // Everything is as it was.
  await expect(card(page).getByRole('heading')).toHaveText(name);
  await expect(map(page)).toBeFocused();

  await button(page, 'Cinema mode').click();
  await exit.click();
  await expect(button(page, 'Settings')).toBeVisible();

  // While somebody writes, it is a letter.
  await button(page, 'Rename').click();
  await card(page).getByRole('textbox').fill('');
  await page.keyboard.type('Heather');
  await expect(card(page).getByRole('textbox')).toHaveValue('Heather');
  await page.keyboard.press('Escape');
  await button(page, 'Help').click();
  await page.keyboard.press('h');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(exit).toBeHidden();
});

for (const way of ['swift', 'plain'] as const) {
  test(`a photo shows the world and nothing else, drawn the ${way} way`, async ({ page }) => {
    if (way === 'plain') {
      await page.addInitScript(() => {
        localStorage.setItem('minik-dunya.simple', 'yes');
      });
    }
    await openKnown(page);
    if (way === 'swift') await needCard(page);
    await expect(painter(page)).toHaveAttribute('data-painter', way);
    await button(page, 'Follow the next animal').click();
    const ring = await look(page);
    await page.keyboard.press('h');
    // Then the frame of the focus is gone as well.
    const bar = page.getByRole('group', { name: 'Cinema mode' });
    await expect(bar).toHaveCSS('opacity', '0', { timeout: 10_000 });
    const clean = await look(page);
    expect(await difference(page, ring, clean)).toBeGreaterThan(0);
    // Not only the first one.
    for (let count = 0; count < 2; count++) {
      // A move of the mouse brings the buttons back.
      await page.mouse.move(300 + count, 300);
      const download = page.waitForEvent('download');
      await button(page, 'Take a photo').click();
      const file = await download;
      // Some systems do not like the space.
      expect(file.suggestedFilename()).toMatch(/^Shared[ _]world\.png$/);
      const photo = await readFile(await file.path());
      expect(photo.subarray(1, 4).toString()).toBe('PNG');
      expect(await difference(page, photo.toString('base64'), clean)).toBeLessThan(0.1);
    }
    await expect(page.getByText('The photo is downloaded.')).toBeVisible();
    await page.keyboard.press('h');
    await expect(card(page)).toBeVisible();
    expect(await difference(page, clean, await look(page))).toBeGreaterThan(0);
  });
}

test('plants, water and shadows only move for those who like it, and never flash', async ({
  page,
}) => {
  // A windy wood without any animals.
  const setup = readyWorld('empty', 7);
  const wood = setup.terrain.map((kind, at) =>
    kind === Terrain.meadow && at % 7 < 2 ? Terrain.tree : kind,
  );
  await openAt(page, 300, { ...setup, terrain: wood }, 0);
  /** How much changes within a second and a half. */
  const change = async () => {
    const before = await glance(page);
    await page.waitForTimeout(1500);
    return difference(page, before, await glance(page));
  };
  await button(page, 'Play').click();
  await page.waitForTimeout(500);
  const still = await change();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForTimeout(1500);
  const lively = await change();
  // Without a graphics card there are no shadows, and only a few things move.
  const swift = (await painter(page).getAttribute('data-painter')) === 'swift';
  expect(still).toBeLessThan(swift ? 0.3 : 0.05);
  expect(lively).toBeGreaterThan(swift ? 1 : 0.1);
  await button(page, '5×').click();
  expect(await strongestFlash(page)).toBeLessThan(0.25);
});

test('the minimap shows where one is, and leads elsewhere', async ({ page }) => {
  await openKnown(page);
  const minimap = page.getByRole('img', { name: 'Minimap' });
  const frame = minimap.locator('div');
  const middle = async () => {
    const [box, all] = [await frame.boundingBox(), await minimap.boundingBox()];
    if (!box || !all) throw new Error('There is no minimap');
    return {
      x: (box.x + box.width / 2 - all.x) / all.width,
      y: (box.y + box.height / 2 - all.y) / all.height,
    };
  };
  const { width, height } = (await minimap.boundingBox()) ?? { width: 0, height: 0 };
  const before = await look(page);
  for (const [x, y] of [
    [0.3, 0.6],
    [0.7, 0.4],
  ] as const) {
    await minimap.click({ position: { x: x * width, y: y * height } });
    await expect.poll(async () => (await middle()).x).toBeCloseTo(x, 1);
    await expect.poll(async () => (await middle()).y).toBeCloseTo(y, 1);
  }
  expect(await look(page)).not.toBe(before);
  // At the edge of the map, the camera stops.
  await minimap.click({ position: { x: 5, y: 5 } });
  await expect.poll(async () => (await middle()).x).toBeLessThan(0.25);
  expect((await frame.boundingBox())?.x).toBeGreaterThanOrEqual(
    ((await minimap.boundingBox())?.x ?? 0) - 1,
  );

  await button(page, 'Minimap').click();
  await expect(minimap).toBeHidden();
  await button(page, 'Minimap').click();
  await expect(minimap).toBeVisible();
});

test('the minimap is never black when it comes back', async ({ page }) => {
  await openKnown(page);
  const minimap = page.getByRole('img', { name: 'Minimap' });
  for (const [away, back] of [
    ['Cinema mode', 'Show the controls'],
    ['Minimap', 'Minimap'],
  ] as const) {
    await button(page, away).click();
    await expect(minimap).toBeHidden();
    // Looks at it as soon as it is on the page, before the browser shows it.
    const first = page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const observer = new MutationObserver(() => {
            const canvas = document.querySelector<HTMLCanvasElement>(
              '[aria-label="Minimap"] canvas',
            );
            if (!canvas) return;
            observer.disconnect();
            const { width, height } = canvas;
            const pixel = canvas.getContext('2d')?.getImageData(width >> 1, height >> 1, 1, 1);
            resolve([...(pixel?.data.slice(0, 3) ?? [])]);
          });
          observer.observe(document.body, { childList: true, subtree: true });
        }),
    );
    await page.mouse.move(600, 400);
    await button(page, back).click();
    expect((await first).reduce((sum, channel) => sum + channel, 0)).toBeGreaterThan(100);
  }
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
    await openBrushes(page, 'Ground');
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
    // Two languages with a dozen checks each.
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await open(page);
    // On a phone, it only comes when it is asked for.
    const minimap = page.getByRole('img', { name: 'Minimap' });
    if (viewport.width < 1024) await button(page, 'Minimap').click();
    await expect(minimap).toBeVisible();
    await button(page, 'Follow the next animal').click();
    await button(page, 'Pause').click();
    await expect(page.getByLabel('Season and weather')).toBeVisible();
    const check = async () => {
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
    };
    const map = page.getByRole('application');
    for (const [
      language,
      help,
      close,
      worldsName,
      brushes,
      nature,
      rain,
      quake,
      calm,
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
        'Forces of nature',
        'Rain',
        'Earthquake',
        'Calm it',
        'World log',
        'Settings',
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
        'Doğa olayları',
        'Yağmur',
        'Deprem',
        'Dindir',
        'Dünya günlüğü',
        'Ayarlar',
        'Nüfus grafiği',
        'Özet tablo',
        'Bağlantı',
      ],
    ] as const) {
      await page.getByRole('combobox').selectOption(language);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await check();
      await map.focus();
      await page.keyboard.press('h');
      await expect(button(page, settings)).toBeHidden();
      await check();
      await page.keyboard.press('h');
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
      await button(page, nature).click();
      await button(page, rain).click();
      await expect(button(page, rain)).toHaveAttribute('aria-pressed', 'true');
      await check();
      await button(page, rain).click();
      await expect(button(page, rain)).toHaveAttribute('aria-pressed', 'false');
      // The longest message about a disaster, next to its buttons.
      await button(page, quake).click();
      await page
        .getByRole('application')
        .click({ position: { x: viewport.width / 2, y: viewport.height / 2 - 40 } });
      await expect(button(page, calm)).toBeVisible();
      await check();
      await button(page, calm).click();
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
