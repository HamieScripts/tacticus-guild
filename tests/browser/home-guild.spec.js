const { test, expect } = require('@playwright/test');

const storageKey = 'sb-sfopnvujadyojxcpeovb-auth-token';
const praetorians = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
const other = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const third = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const names = { [praetorians]: '[TW] Praetorians of Terra', [other]: 'Other Guild', [third]: 'Third Guild' };

// Stands in for Supabase: `saved.guildId` is the User's row in home_guild.
async function stubSupabase(page, saved = { guildId: null }) {
  await page.route('**/rest/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/home_guild')) {
      if (request.method() === 'POST') {
        saved.guildId = request.postDataJSON().guild_id;
        return route.fulfill({ status: 201, body: '' });
      }
      return route.fulfill({ json: saved.guildId
        ? [{ guild_id: saved.guildId, guilds: { name: names[saved.guildId] } }] : [] });
    }
    const rows = path.endsWith('/guilds') ? Object.entries(names).map(([id, name]) => ({ id, name })) : [];
    return route.fulfill({ json: rows });
  });
  return saved;
}

async function signIn(page) {
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({
      access_token: 'test-access-token', refresh_token: 'test-refresh-token', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      user: { id: 'test-user', email: 'member@example.com', user_metadata: {} }
    }));
  }, storageKey);
}

const indicator = page => page.locator('.home-guild-indicator');
const menu = page => page.getByRole('button', { name: 'Open user menu' });
const save = page => page.getByRole('button', { name: 'Set current guild as Home Guild' });

test('a User sets and changes their Home Guild, and the site opens on it', async ({ page }) => {
  await signIn(page);
  const saved = await stubSupabase(page);

  await page.goto(`/index.html?guild=${other}`);
  await menu(page).click();
  await save(page).click();
  await menu(page).click();
  await expect(indicator(page)).toHaveText('Home Guild: Other Guild');
  await expect(save(page)).toHaveCount(0);
  expect(saved.guildId).toBe(other);

  await page.goto('/index.html?tab=time');
  await expect(page).toHaveURL(new RegExp(`tab=time&guild=${other}$`));
  await expect(page.getByRole('heading', { name: 'Other Guild' })).toBeVisible();

  await page.goto(`/index.html?guild=${third}`);
  await menu(page).click();
  await save(page).click();
  await menu(page).click();
  await expect(indicator(page)).toHaveText('Home Guild: Third Guild');
  expect(saved.guildId).toBe(third);
});

test('?guild= wins over the Home Guild, and viewing never changes it', async ({ page }) => {
  await signIn(page);
  const saved = await stubSupabase(page, { guildId: other });

  for (const id of [third, praetorians]) {
    await page.goto(`/index.html?guild=${id}`);
    await menu(page).click();
    await expect(indicator(page)).toHaveText('Home Guild: Other Guild');
    await expect(page.getByRole('heading', { name: names[id] === '[TW] Praetorians of Terra' ? 'Praetorians of Terra' : names[id] })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('guild')).toBe(id);
  }
  expect(saved.guildId).toBe(other);
});

test('menu returns to the Home Guild and the picker identifies both guilds', async ({ page }) => {
  await signIn(page);
  await stubSupabase(page, { guildId: other });
  await page.goto(`/index.html?guild=${third}`);
  await menu(page).click();
  await expect(page.getByRole('button', { name: 'Go to Home Guild' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch guild' }).click();
  await expect(page.getByRole('button', { name: /Other Guild.*Home Guild/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Third Guild.*Current guild/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeFocused();
  await menu(page).click();
  await page.getByRole('button', { name: 'Go to Home Guild' }).click();
  await expect(page).toHaveURL(new RegExp(`guild=${other}$`));
});

test('every document opens on the Home Guild', async ({ page }) => {
  await signIn(page);
  await stubSupabase(page, { guildId: other });
  for (const path of ['guild-wars.html', 'guild-wars-battle-log.html', 'guild-raid.html', 'guild-teams.html', 'player-page.html', 'report-cards.html']) {
    await page.goto(`/${path}`);
    await expect(page).toHaveURL(new RegExp(`${path}\\?guild=${other}`));
    expect(page.url()).not.toContain('Praetorians');
    await expect(page).toHaveTitle(/Other Guild/);
  }
});

test('a User without a Home Guild sees Praetorians of Terra', async ({ page }) => {
  await signIn(page);
  await stubSupabase(page);
  await page.goto('/index.html');
  await menu(page).click();
  await expect(save(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Praetorians of Terra' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('guild')).toBe(praetorians);
});

test('a signed-out visitor is asked to sign in and returns to the same Guild', async ({ page }) => {
  await stubSupabase(page);
  await page.route('**/auth/v1/authorize**', route => route.fulfill({ body: 'Provider' }));
  await page.goto('/index.html');
  await menu(page).click();
  await save(page).click();
  await expect(page.getByText('Sign in to save this guild as your Home Guild.')).toBeVisible();
  const request = page.waitForRequest('**/auth/v1/authorize**');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  const redirect = new URL(new URL((await request).url()).searchParams.get('redirect_to'));
  expect(redirect.searchParams.get('guild')).toBe(praetorians);
});

test('signing in to save a Home Guild completes the requested save once', async ({ page }) => {
  const saved = await stubSupabase(page);
  let saves = 0;
  await page.route('**/rest/v1/home_guild**', route => {
    if (route.request().method() === 'POST') {
      saves++;
      saved.guildId = route.request().postDataJSON().guild_id;
      return route.fulfill({ status: 201, body: '' });
    }
    return route.fulfill({ json: saved.guildId
      ? [{ guild_id: saved.guildId, guilds: { name: names[saved.guildId] } }] : [] });
  });
  await page.route('**/auth/v1/authorize**', route => route.fulfill({ body: 'Provider' }));
  await page.route('**/auth/v1/user', route => route.fulfill({
    json: { id: 'test-user', email: 'member@example.com', user_metadata: {}, app_metadata: {} }
  }));
  await page.goto(`/index.html?guild=${other}`);
  await menu(page).click();
  await save(page).click();
  const request = page.waitForRequest('**/auth/v1/authorize**');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  const redirect = new URL(new URL((await request).url()).searchParams.get('redirect_to'));
  redirect.hash = 'access_token=callback-token&refresh_token=callback-refresh&expires_in=3600&token_type=bearer';
  await page.goto(redirect.href);
  await expect(page.getByText('Home Guild set to Other Guild.')).toBeVisible();
  expect(saved.guildId).toBe(other);
  expect(saves).toBe(1);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Other Guild' })).toBeVisible();
  expect(saves).toBe(1);
});

test('cancelled sign-in does not save a Home Guild on a later sign-in', async ({ page }) => {
  const saved = await stubSupabase(page);
  await page.route('**/auth/v1/user', route => route.fulfill({
    json: { id: 'test-user', email: 'member@example.com', user_metadata: {}, app_metadata: {} }
  }));
  await page.goto(`/index.html?guild=${other}`);
  await page.evaluate(id => sessionStorage.setItem('tacticus-pending-home-guild', id), other);
  await page.goto(`/index.html?guild=${other}&tab=time#error=access_denied`);
  await expect(page.getByText('Sign-in was cancelled or failed. Please try again.')).toBeVisible();
  await page.goto(`/index.html?guild=${other}#access_token=callback-token&refresh_token=callback-refresh&expires_in=3600&token_type=bearer`);
  await menu(page).click();
  await expect(page.getByText('member@example.com')).toBeVisible();
  await expect(page.getByText('No Home Guild set')).toBeVisible();
  expect(saved.guildId).toBeNull();
});

test('a stalled then failing Home Guild lookup leaves public pages usable', async ({ page }) => {
  await signIn(page);
  await stubSupabase(page);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/rest/v1/home_guild**', async route => {
    await gate;
    await route.fulfill({ status: 400, json: { message: 'Unavailable' } });
  });
  try {
    await page.goto('/guild-raid.html');
    await expect(page.getByRole('status').filter({ hasText: 'Loading Guild...' })).toBeVisible();
    await expect(page.locator('.site-scroll')).toBeVisible();
  } finally {
    release();
  }
  await menu(page).click();
  await expect(indicator(page)).toHaveText('Home Guild could not be loaded.');
  await expect(page.getByRole('heading', { name: 'Praetorians of Terra' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('guild')).toBe(praetorians);
});

test('a Home Guild lookup that succeeds after the loading timeout still opens the Home Guild', async ({ page }) => {
  await signIn(page);
  await stubSupabase(page, { guildId: other });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let first = true;
  await page.route('**/rest/v1/home_guild**', async route => {
    if (first) {
      first = false;
      await gate;
    }
    return route.fulfill({ json: [{ guild_id: other, guilds: { name: names[other] } }] });
  });
  try {
    await page.goto('/guild-raid.html');
    await expect(page.locator('.site-scroll')).toBeVisible();
  } finally {
    release();
  }
  await expect(page).toHaveURL(new RegExp(`guild=${other}`));
  await expect(page.getByRole('heading', { name: 'Other Guild' })).toBeVisible();
});

test('a failed save is reported and keeps the previous Home Guild', async ({ page }) => {
  await signIn(page);
  await stubSupabase(page, { guildId: other });
  await page.route('**/rest/v1/home_guild**', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 400, json: { message: 'Unavailable' } })
    : route.fallback());
  await page.goto(`/index.html?guild=${third}`);
  await menu(page).click();
  await save(page).click();
  await expect(page.getByText('Could not save your Home Guild. Please try again.')).toBeVisible();
  await menu(page).click();
  await expect(indicator(page)).toHaveText('Home Guild: Other Guild');
});
