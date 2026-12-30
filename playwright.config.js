const { defineConfig } = require('@playwright/test');
const port = process.env.PLAYWRIGHT_PORT || '4173';

module.exports = defineConfig({
  testDir: './tests/browser',
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command: `npx http-server dist/site -a 127.0.0.1 -p ${port} -c-1`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
  },
});