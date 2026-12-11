const { defineConfig, devices } = require("@playwright/test");
const { PORT, BASE_URL, FIXTURE_TOKEN } = require("./tests/browser/settings.cjs");

module.exports = defineConfig({
  testDir: "./tests/browser",
  timeout: 20_000,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: BASE_URL,
    colorScheme: "dark",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "python3 -B -m tests.browser_server",
    url: BASE_URL,
    env: { PORT: String(PORT), BOT_TOKEN: FIXTURE_TOKEN },
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
  },
  projects: [
    { name: "mobile-chromium", use: { ...devices["Pixel 7"], browserName: "chromium" } },
    { name: "mobile-webkit", use: { ...devices["iPhone 13"], browserName: "webkit" } },
  ],
});
