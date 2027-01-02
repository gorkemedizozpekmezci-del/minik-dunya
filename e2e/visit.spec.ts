import { expect, test, type Page } from '@playwright/test';
import { writeLink } from '../src/share/link.ts';
import { readyWorld } from '../src/worlds/index.ts';
import { button, expectFitting, expectReady, glance, map, open, openBrushes } from './helpers.ts';

// All pages of a browser meet in the same world, so these tests go one after the other.
test.describe.configure({ mode: 'default' });

/** Does something to the server, which is the real one but runs on this computer. */
async function server(
  page: Page,
  order: 'new' | 'restart' | 'down' | 'up' | 'quota' | 'count',
): Promise<number> {
  const agent = await page.evaluate(() => navigator.userAgent);
  const answer = await page.request.post(`http://localhost:4175/test/${order}`, {
    headers: { 'User-Agent': agent },
  });
  return Number(await answer.text());
}

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Your name' });
const bar = (page: Page) => page.getByRole('region', { name: 'Connection to Our World' });
/** The list of the saved ones comes before the one of those to start with. */
const ownWorlds = (page: Page) =>
  page.getByRole('dialog', { name: 'Worlds' }).getByRole('list').first().getByRole('listitem');
const weather = (page: Page) => page.getByLabel('Season and weather');

async function visit(page: Page, name: string): Promise<void> {
  await page.goto('/#toplu');
  await nameField(page).fill(name);
  await button(page, 'Our World').click();
  // The own world is saved first, and until then it is still there.
  await expect(page.getByRole('heading', { name: 'Our World', level: 1 })).toBeVisible();
  await expectReady(page);
  await expect(bar(page)).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await server(page, 'new');
});

test('nothing goes over the network in the beginning and in the own world', async ({
  page,
  baseURL,
}) => {
  const requests: string[] = [];
  const sockets: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('websocket', (socket) => sockets.push(socket.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  const visits = () => page.workers().filter((worker) => worker.url().includes('visit'));

  await page.goto('/');
  await expect(nameField(page)).toBeVisible();
  await nameField(page).fill('Ada');
  await page.waitForTimeout(1000);
  expect(visits()).toEqual([]);
  // There is not even a world yet.
  await expect(map(page)).toHaveCount(0);

  await nameField(page).press('Enter');
  await expectReady(page);
  await button(page, '5×').click();
  await page.waitForTimeout(3000);
  await page.reload();
  await expectReady(page);
  expect(visits()).toEqual([]);
  expect(requests.some((url) => url.includes('visit'))).toBe(false);
  expect(sockets).toEqual([]);
  expect(await server(page, 'count')).toBe(0);

  // All of this would have been noticed.
  await button(page, 'Worlds').click();
  await button(page, 'Change your name or your world').click();
  await expect(nameField(page)).toHaveValue('Ada');
  await button(page, 'Our World').click();
  await expect.poll(() => server(page, 'count')).toBe(1);
  expect(visits()).toHaveLength(1);
  expect(requests.some((url) => url.includes('visit'))).toBe(true);
  expect(requests.filter((url) => /^http/.test(url) && !url.startsWith(`${baseURL}/`))).toEqual([]);
  expect(errors).toEqual([]);
});

test('a link to a world opens it at once, and never online', async ({ page }) => {
  const link = await writeLink(readyWorld('lakeside', 7));
  await page.goto(`/${link}`);
  await expectReady(page);
  await expect(nameField(page)).toBeHidden();
  await expect(button(page, 'Worlds')).toBeVisible();
  expect(await server(page, 'count')).toBe(0);

  // Not even for someone who was in the shared world the last time.
  await visit(page, 'Ada');
  // First away from there, because an open page would connect to the new one again.
  await page.goto('about:blank');
  await server(page, 'new');
  await page.goto(`/${link}`);
  await expectReady(page);
  await expect(button(page, 'Worlds')).toBeVisible();
  expect(await server(page, 'count')).toBe(0);
});

test('an invitation asks for a name, and the page remembers it', async ({ page }) => {
  await page.goto('/#toplu');
  await expect(page.getByText('You are invited to Our World.')).toBeVisible();
  await expect(nameField(page)).toBeFocused();
  await button(page, 'Our World').click();
  await expect(page.getByRole('alert')).toHaveText('Write a name first to go to Our World.');
  await expect(nameField(page)).toBeFocused();
  await nameField(page).fill('fuck');
  await expect(page.getByRole('alert')).toBeEmpty();
  await button(page, 'Our World').click();
  await expect(page.getByRole('alert')).toHaveText('This name cannot be used. Try another one.');
  expect(await server(page, 'count')).toBe(0);

  await nameField(page).fill('Ada');
  await button(page, 'Our World').click();
  await expectReady(page);
  await page.reload();
  await expectReady(page);
  await expect(bar(page)).toBeHidden();
  await button(page, 'Change your name or your world').click();
  await expect(nameField(page)).toHaveValue('Ada');
  await expect(button(page, 'Our World')).toHaveAttribute('aria-current', 'true');

  // Another name is a new visit.
  const before = await server(page, 'count');
  await nameField(page).fill('Grace');
  await button(page, 'Our World').click();
  await expect.poll(() => server(page, 'count')).toBe(before + 1);
  await expectReady(page);
});

test('the own world is saved before the shared one comes, and nothing mixes them up', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/${await writeLink(readyWorld('lakeside', 7))}`);
  await expectReady(page);
  await button(page, 'Close the message').click();
  const untouched = await glance(page);
  await openBrushes(page, 'Ground');
  await button(page, 'Rock').click();
  await map(page).click({ position: { x: 500, y: 400 } });
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'false');
  await button(page, 'Brushes').click();
  await page.mouse.move(5, 300);
  const drawn = await glance(page);
  expect(drawn).not.toBe(untouched);

  await button(page, 'Worlds').click();
  await button(page, 'Change your name or your world').click();
  await nameField(page).fill('Ada');
  await button(page, 'Our World').click();
  await expectReady(page);
  await expect(button(page, 'Undo')).toBeHidden();
  await page.waitForTimeout(1500);
  expect(await glance(page)).not.toBe(drawn);

  await button(page, 'Change your name or your world').click();
  await button(page, 'My World').click();
  await expectReady(page);
  await page.mouse.move(5, 300);
  await expect.poll(() => glance(page)).toBe(drawn);
  await button(page, 'Worlds').click();
  // The shared world is not one of the own ones.
  await expect(ownWorlds(page)).toHaveCount(1);
});

test('two visitors are in the same world, and only time for all is left', async ({
  page,
  context,
}) => {
  await visit(page, 'Ada');
  const other = await context.newPage();
  await other.goto('/');
  await expectReady(other);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Our World');
  for (const name of ['Worlds', '1×', '5×', 'Population chart']) {
    await expect(button(page, name)).toBeHidden();
  }
  await button(page, 'Settings').click();
  await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nature' })).toBeHidden();
  await expect(page.getByLabel('Always daytime')).toBeVisible();
  await button(page, 'Close the settings').click();

  await openBrushes(page, 'Forces of nature');
  await expect(weather(other)).not.toContainText('Rain');
  await button(page, 'Rain').click();
  for (const each of [page, other]) await expect(weather(each)).toContainText('Rain');

  // It is the same one after a restart of the server.
  await server(page, 'down');
  await expect(bar(page)).toBeVisible();
  // What was done is saved within two seconds.
  await page.waitForTimeout(2500);
  await server(page, 'restart');
  await server(page, 'up');
  await page.reload();
  await expectReady(page);
  await expect(weather(page)).toContainText('Rain');
});

test('a wish that is refused always comes with a reason', async ({ page }) => {
  await visit(page, 'Ada');
  await openBrushes(page, 'Forces of nature');
  const alert = page.getByRole('alert');
  await button(page, 'Earthquake').click();
  await map(page).click({ position: { x: 500, y: 400 } });
  await expect(alert).toContainText(/too early for this\. Try again in \d+ (s|min)\./);

  await button(page, 'Close the message').click();
  await expect(alert).toBeHidden();

  // Nothing is left of it when something else is more important.
  await button(page, 'Earthquake').click();
  await button(page, 'Earthquake').click();
  await map(page).click({ position: { x: 500, y: 400 } });
  await expect(alert).toBeVisible();
  await server(page, 'down');
  await expect(bar(page)).toBeVisible();
  await expect(alert).toBeHidden();
  await button(page, 'Rain').click();
  await expect(alert).toContainText('You are not connected now. This was not sent.');
});

test('everyone can read who did what, and go there', async ({ page, context }) => {
  // A name is only text, whatever it looks like.
  const name = '<b>Ada</b>{count}';
  await visit(page, name);
  await expect(page.getByText(`Only you are here now. Your name: ${name}.`)).toBeAttached();
  const other = await context.newPage();
  await other.goto('/');
  await expectReady(other);
  for (const each of [page, other]) {
    await expect(each.getByText('2 people are here now.')).toBeAttached({ timeout: 15_000 });
  }
  await button(other, 'World log').click();
  const log = other.getByRole('region', { name: 'World log' });
  await expect(log).toContainText('Nobody has done anything yet.');

  // The map is another one each time. A fox could not be put everywhere, but so many rocks can.
  await openBrushes(page, 'Ground');
  await button(page, 'Rock').click();
  await button(page, 'Large').click();
  await map(page).click({ position: { x: 640, y: 420 } });
  await openBrushes(page, 'Forces of nature');
  await button(page, 'Rain').click();
  // The newest is the first.
  await expect(log.getByRole('listitem')).toHaveText([
    `now${name} made it rain.`,
    `now${name} placed rocks.`,
  ]);
  // Rain is everywhere, so there is nowhere to go.
  await expect(log.getByRole('listitem').first().getByRole('button')).toHaveCount(0);
  await button(other, 'Freeze the picture').click();
  await other.waitForTimeout(2000);
  const before = await glance(other);
  await log.getByRole('button', { name: 'placed rocks.' }).click();
  await expect.poll(() => glance(other)).not.toBe(before);
  // The log of nature goes on with the picture.
  await button(other, 'Go on').click();
  await button(other, 'Nature').click();
  await expect(log).toContainText('It started to rain.');

  // What was taken back has never happened.
  await button(other, 'Visitors').click();
  await button(page, 'Undo').click();
  await expect(log.getByRole('listitem')).toHaveCount(1);
  await other.close();
  await expect(page.getByText('Only you are here now.')).toBeAttached({ timeout: 15_000 });
});

test('weather and disasters tell how long to wait', async ({ page }) => {
  await visit(page, 'Ada');
  await openBrushes(page, 'Forces of nature');
  const tray = page.getByRole('region', { name: 'Brushes' });
  await expect(tray).toContainText(/The next disaster can start in \d+ s\./);
  await expect(tray).not.toContainText('The weather can change');
  await button(page, 'Rain').click();
  await expect(tray).toContainText(/The weather can change in 4\d s\./);
  const snow = button(page, 'Snow');
  await expect(snow).toHaveAccessibleDescription(/The weather can change in/);
  await snow.click();
  await expect(page.getByRole('alert')).toContainText(/too early for this\. Try again in 4\d s\./);
  await expect(button(page, 'Trees')).toHaveCount(0);
  await button(page, 'Animals').click();
  await expect(tray).not.toContainText('can start in');
});

test('a stroke can be seen before the answer, and goes if there is none', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, 'Ada');
  await openBrushes(page, 'Ground');
  await button(page, 'Rock').click();
  await button(page, 'Large').click();
  await page.mouse.move(600, 300);
  await page.waitForTimeout(1500);
  const before = await glance(page);
  await page.mouse.down();
  await page.mouse.move(640, 300, { steps: 2 });
  await expect(async () => {
    expect(await glance(page)).not.toBe(before);
  }).toPass();
  // Nothing was sent yet, and now there is nobody to send it to.
  await server(page, 'down');
  await expect(bar(page)).toBeVisible();
  await page.mouse.up();
  await page.mouse.move(600, 300);
  await expect.poll(() => glance(page)).toBe(before);
});

test('only the picture can be stopped, and it stands still for who prefers that', async ({
  page,
}) => {
  await visit(page, 'Ada');
  const clock = () => page.getByLabel('Population').innerText();
  await button(page, 'Freeze the picture').click();
  // The light still becomes what it should be.
  await page.waitForTimeout(2000);
  const still = await glance(page);
  const counts = await clock();
  await page.waitForTimeout(3000);
  expect(await glance(page)).toBe(still);
  expect(await clock()).toBe(counts);
  // The world has gone on, and the connection is still there.
  await expect(bar(page)).toBeHidden();
  await button(page, 'Go on').click();
  await expect.poll(() => glance(page)).not.toBe(still);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expectReady(page);
  await expect(button(page, 'Go on')).toBeVisible();
});

test('a lost connection comes back, and the own world is always near', async ({ page }) => {
  await visit(page, 'Ada');
  await server(page, 'down');
  await expect(bar(page)).toContainText(
    'Our World cannot be reached. It will be tried again soon.',
  );
  // It comes back by itself.
  await server(page, 'up');
  await expect(bar(page)).toBeHidden({ timeout: 20_000 });

  await server(page, 'down');
  await expect(button(page, 'Try now')).toBeVisible();
  await page.waitForTimeout(4000);
  await server(page, 'up');
  await button(page, 'Try now').click();
  await expect(bar(page)).toBeHidden();

  // Also when it was never there.
  await server(page, 'down');
  await page.reload();
  await bar(page).getByRole('button', { name: 'My World' }).click();
  await expectReady(page);
  await expect(button(page, 'Worlds')).toBeVisible();
  await expect(bar(page)).toBeHidden();
  const tries = await server(page, 'count');
  await page.waitForTimeout(3000);
  expect(await server(page, 'count')).toBe(tries);
});

test('at the end of the allowance of a day, it says when it goes on', async ({ page }) => {
  await visit(page, 'Ada');
  await server(page, 'quota');
  await expect(bar(page)).toContainText(
    /reached its limit for today\. It opens again at [\d:]+(\s[AP]M)?\. My World is always open\./,
    { timeout: 20_000 },
  );
  const tries = await server(page, 'count');
  await page.waitForTimeout(3000);
  // It does not use up even more by trying again and again.
  expect(await server(page, 'count')).toBe(tries);
  await bar(page).getByRole('button', { name: 'My World' }).click();
  await expectReady(page);
  await expect(button(page, '5×')).toBeVisible();
});

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['a narrow phone', { width: 320, height: 568 }],
] as const) {
  test(`the way in is accessible and fits on ${name}, in both languages`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    for (const [language, shared, change, close, label, brushes, nature, rain, log] of [
      [
        ...(['en', 'Our World', 'Change your name or your world', 'Close'] as const),
        ...([
          'Connection to Our World',
          'Brushes',
          'Forces of nature',
          'Rain',
          'World log',
        ] as const),
      ],
      [
        ...(['tr', 'Toplu Dünya', 'Adını veya dünyanı değiştir', 'Kapat'] as const),
        ...([
          'Toplu Dünya bağlantısı',
          'Fırçalar',
          'Doğa olayları',
          'Yağmur',
          'Dünya günlüğü',
        ] as const),
      ],
    ] as const) {
      await server(page, 'up');
      await page.goto('about:blank');
      await page.goto('/');
      await page.evaluate(() => {
        localStorage.clear();
      });
      await page.goto('about:blank');
      await page.goto('/#toplu');
      await page.getByRole('combobox').selectOption(language);
      await button(page, shared).click();
      await expect(page.getByRole('alert')).not.toBeEmpty();
      await expectFitting(page);
      await page.getByRole('textbox').fill('Ada');
      await button(page, shared).click();
      await expect(button(page, change)).toBeVisible();
      await expect(page.locator('[data-painter]')).toBeVisible();
      await button(page, brushes).click();
      await button(page, nature).click();
      await server(page, 'new');
      await expect(page.getByRole('region', { name: label })).toBeVisible();
      await expect(page.getByRole('region', { name: label })).toBeHidden({ timeout: 20_000 });
      // It may have rained in the world before, and then a click would end the rain.
      await expect(button(page, rain)).toHaveAttribute('aria-pressed', 'false');
      await button(page, rain).click();
      await expect(page.locator('#tools-wait')).toContainText(/4\d/);
      await expectFitting(page);
      // On the smallest screens the brushes cover the lower buttons until they are closed.
      await button(page, brushes).click();
      await button(page, log).click();
      await expect(page.getByRole('listitem')).toHaveCount(1);
      await expectFitting(page);
      await button(page, change).click();
      await expectFitting(page);
      await button(page, close).click();
      await server(page, 'down');
      await expect(page.getByRole('region', { name: label })).toBeVisible();
      await expectFitting(page);
    }
  });
}

test('the shared world can be reached and shaped with the keyboard alone', async ({ page }) => {
  await page.goto('/#toplu');
  // Whoever was invited begins with the name.
  await expect(page.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('Ada');
  await page.keyboard.press('Tab');
  await expect(button(page, 'My World')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Our World')).toBeFocused();
  await page.keyboard.press('Enter');
  await expectReady(page);
  const press = async (name: string) => {
    await button(page, name).focus();
    await page.keyboard.press('Enter');
  };
  await press('Brushes');
  await press('Ground');
  await press('Rock');
  await press('Large');
  await press('World log');
  await map(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const log = page.getByRole('region', { name: 'World log' });
  await expect(log.getByRole('listitem')).toHaveText(['nowAda placed rocks.']);
  await page.keyboard.press('Control+z');
  await expect(log.getByRole('listitem')).toHaveCount(0);
});

test('an invitation can be turned down, and comes again', async ({ page }) => {
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Name and world' });
  for (let time = 0; time < 2; time++) {
    await page.evaluate(() => {
      window.location.hash = '#toplu';
    });
    await expect(dialog).toBeVisible();
    await expect(nameField(page)).toBeFocused();
    await button(page, 'Close').click();
    await expect(dialog).toBeHidden();
  }
  // Also at the very moment when it closes.
  for (let time = 0; time < 5; time++) {
    await page.evaluate(() => {
      document.querySelector<HTMLDialogElement>('dialog[open]')?.close();
      window.location.hash = '#toplu';
    });
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(200);
    await expect(dialog).toBeVisible();
  }
  await expect(nameField(page)).toBeFocused();
  await button(page, 'Close').click();
  await expect(dialog).toBeHidden();
  await expect(button(page, 'Worlds')).toBeVisible();
  expect(await server(page, 'count')).toBe(0);
});

test('a link that is opened in the shared world leads home', async ({ page }) => {
  await open(page);
  await visit(page, 'Ada');
  const link = await writeLink(readyWorld('lakeside', 7));
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, link);
  await expect(button(page, 'Worlds')).toBeVisible();
  await expectReady(page);
  await button(page, 'Worlds').click();
  await expect(ownWorlds(page)).toHaveCount(2);
});
