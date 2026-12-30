const { test, expect } = require('@playwright/test');

const storageKey = 'sb-sfopnvujadyojxcpeovb-auth-token';
const guild = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

async function stubPublicData(page) {
  await page.route('**/rest/v1/**', route => {
    const rows = new URL(route.request().url()).pathname.endsWith('/guilds')
      ? [{ id: guild, name: 'Other Guild' }]
      : [];
    return route.fulfill({ json: rows });
  });
}

test('cancelling User deletion keeps the User signed in', async ({ page }) => {
  let deletes = 0;
  await stubPublicData(page);
  await page.route('**/rest/v1/rpc/delete_my_account', route => {
    deletes++;
    return route.fulfill({ status: 204 });
  });
  await page.addInitScript(({ key }) => {
    localStorage.setItem(key, JSON.stringify({
      access_token: 'test-access-token', refresh_token: 'test-refresh-token', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      user: { id: 'test-user', email: 'member@example.com', user_metadata: {} }
    }));
  }, { key: storageKey });
  await page.goto(`/index.html?guild=${guild}`);
  await page.getByRole('button', { name: 'User' }).click();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete User' }).click();
  await expect(page.getByRole('button', { name: 'User', exact: true })).toBeVisible();
  expect(deletes).toBe(0);
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).not.toBeNull();
});

test('confirming User deletion calls the server and signs out', async ({ page }) => {
  await stubPublicData(page);
  await page.route('**/auth/v1/logout**', route => route.fulfill({ status: 404, json: { msg: 'User not found' } }));
  let authorization;
  await page.route('**/rest/v1/rpc/delete_my_account', route => {
    authorization = route.request().headers().authorization;
    return route.fulfill({ status: 204 });
  });
  await page.addInitScript(({ key }) => {
    localStorage.setItem(key, JSON.stringify({
      access_token: 'test-access-token', refresh_token: 'test-refresh-token', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      user: { id: 'test-user', email: 'member@example.com', user_metadata: {} }
    }));
  }, { key: storageKey });
  await page.goto(`/index.html?guild=${guild}`);
  await page.getByRole('button', { name: 'User', exact: true }).click();
  page.once('dialog', dialog => {
    expect(dialog.message()).toBe('Delete this User and Home Guild? This cannot be undone.');
    dialog.accept();
  });
  await page.getByRole('button', { name: 'Delete User' }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByText('User and Home Guild deleted.')).toBeVisible();
  expect(authorization).toBe('Bearer test-access-token');
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
  await expect(page).toHaveURL(new RegExp(`guild=${guild}`));
});

test('a failed User deletion leaves the User signed in and reports the error', async ({ page }) => {
  await stubPublicData(page);
  await page.route('**/rest/v1/rpc/delete_my_account', route => route.fulfill({ status: 500, json: { message: 'Unavailable' } }));
  await page.addInitScript(({ key }) => {
    localStorage.setItem(key, JSON.stringify({
      access_token: 'test-access-token', refresh_token: 'test-refresh-token', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      user: { id: 'test-user', email: 'member@example.com', user_metadata: {} }
    }));
  }, { key: storageKey });
  await page.goto(`/index.html?guild=${guild}`);
  await page.getByRole('button', { name: 'User', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete User' }).click();
  await expect(page.getByText('Could not delete the User. Please try again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'User', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete User' })).toBeEnabled();
});

test('a saved session appears in the User menu and can sign out', async ({ page }) => {
  await stubPublicData(page);
  await page.route('**/auth/v1/logout**', route => route.fulfill({ status: 204 }));
  await page.goto(`/index.html?guild=${guild}`);
  await page.evaluate(({ key }) => {
    localStorage.setItem(key, JSON.stringify({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      expires_in: 3600,
      user: { id: 'test-user', email: 'member@example.com', user_metadata: { full_name: 'Guild Member' } },
    }));
  }, { key: storageKey });
  await page.reload();
  await page.getByRole('button', { name: 'User', exact: true }).click();
  await expect(page.getByText('Guild Member')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`guild=${guild}`));
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
});

test('a failed OAuth callback leaves public guild search usable and reports the failure', async ({ page }) => {
  await stubPublicData(page);
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 503, json: { msg: 'Auth unavailable' } }));
  await page.goto(`/index.html?guild=${guild}#access_token=invalid&refresh_token=invalid&expires_in=3600&token_type=bearer`);
  await expect(page.getByText(/sign-in.*failed/i)).toBeVisible();
  await expect(page).not.toHaveURL(/access_token=/);
  await expect(page.getByRole('heading', { name: 'Other Guild' })).toBeVisible();
  await page.getByRole('button', { name: /viewed guild/i }).click();
  await page.getByRole('searchbox', { name: /search guilds/i }).fill('other');
  await expect(page.getByRole('button', { name: /Other Guild.*partial/i })).toBeVisible();
});

test('a successful OAuth callback persists the session on the same Guild', async ({ page }) => {
  await stubPublicData(page);
  await page.route('**/auth/v1/user', route => route.fulfill({
    json: { id: 'test-user', email: 'member@example.com', user_metadata: { full_name: 'Guild Member' }, app_metadata: {} }
  }));
  await page.goto(`/index.html?guild=${guild}#access_token=callback-token&refresh_token=callback-refresh&expires_in=3600&token_type=bearer`);
  await page.getByRole('button', { name: 'User' }).click();
  await expect(page.getByText('Guild Member')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('guild')).toBe(guild);
  expect(new URL(page.url()).hash).toBe('');
  await page.reload();
  await page.getByRole('button', { name: 'User' }).click();
  await expect(page.getByText('Guild Member')).toBeVisible();
});

test('public raid data loads without waiting for a stalled session refresh', async ({ page }) => {
  let releaseRefresh;
  const gate = new Promise(resolve => { releaseRefresh = resolve; });
  await page.addInitScript(({ key }) => {
    localStorage.setItem(key, JSON.stringify({
      access_token: 'expired-token', refresh_token: 'expired-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) - 60, expires_in: 3600,
      user: { id: 'test-user', email: 'member@example.com', user_metadata: {} }
    }));
  }, { key: storageKey });
  await page.route('**/auth/v1/token**', async route => {
    await gate;
    await route.fulfill({ status: 400, json: { error: 'invalid_grant' } });
  });
  await page.route('**/rest/v1/**', route => route.fulfill({ json: [] }));
  const catalog = page.waitForRequest('**/rest/v1/raid_seasons?**');
  try {
    await page.goto('/guild-raid.html', { waitUntil: 'domcontentloaded' });
    const request = await catalog;
    expect(request.headers().authorization).not.toContain('expired-token');
    await expect(page.locator('#raid-boss-grid')).not.toContainText('Loading');
  } finally {
    releaseRefresh();
  }
});

for (const provider of ['google', 'discord']) {
  test(`${provider} sign-in returns to the current document and Guild`, async ({ page }) => {
    await stubPublicData(page);
    await page.route('**/auth/v1/authorize**', route => route.fulfill({ body: 'Provider' }));
    await page.goto(`/guild-raid.html?season=113&guild=${guild}`);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const request = page.waitForRequest('**/auth/v1/authorize**');
    await page.getByRole('button', { name: new RegExp(`continue with ${provider}`, 'i') }).click();
    const url = new URL((await request).url());
    expect(url.searchParams.get('provider')).toBe(provider);
    const redirect = new URL(url.searchParams.get('redirect_to'));
    expect(redirect.pathname).toBe('/guild-raid.html');
    expect(redirect.searchParams.get('season')).toBe('113');
    expect(redirect.searchParams.get('guild')).toBe(guild);
  });
}

for (const callback of [
  '?guild=GUILD&tab=time&error=access_denied&error_description=Cancelled',
  '?guild=GUILD&tab=time#error=access_denied&error_code=access_denied&error_description=Cancelled',
]) {
  test(`cancelled sign-in reports a message and keeps page and Guild (${callback.includes('#') ? 'fragment' : 'query'})`, async ({ page }) => {
    await stubPublicData(page);
    await page.goto(`/index.html${callback.replace('GUILD', guild)}`);
    await expect(page.getByText('Sign-in was cancelled or failed. Please try again.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Other Guild' })).toBeVisible();
    const url = new URL(page.url());
    expect(url.pathname).toBe('/index.html');
    expect(url.searchParams.get('guild')).toBe(guild);
    expect(url.searchParams.get('tab')).toBe('time');
    expect(url.searchParams.has('error')).toBe(false);
    expect(url.hash).toBe('');
  });
}

test('sign-in is available in shared navigation on every document including mobile', async ({ page }) => {
  await stubPublicData(page);
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['index.html', 'guild-wars.html', 'guild-wars-battle-log.html', 'guild-raid.html', 'guild-teams.html', 'player-page.html', 'report-cards.html']) {
    await page.goto(`/${path}`);
    if (path !== 'report-cards.html') await page.getByRole('button', { name: 'Toggle navigation' }).click();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Discord' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeFocused();
  }
});

test('a cancelled sign-in is visible when mobile navigation is closed', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await stubPublicData(page);
  await page.goto(`/index.html?guild=${guild}#error=access_denied`);
  await expect(page.getByText('Sign-in was cancelled or failed. Please try again.')).toBeVisible();
  await expect(page.getByText('Sign-in was cancelled or failed. Please try again.')).toBeInViewport();
});
