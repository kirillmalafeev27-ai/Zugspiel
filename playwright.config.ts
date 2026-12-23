import { defineConfig } from '@playwright/test';

const PORT = 5199;

/**
 * Сквозные тесты идут на dev-сервере: только там доступны `window.__train`, сид уровня и поле
 * читаемости. Без видеокарты браузер рисует процессором, поэтому ожидания щедрые, а число
 * проходов света при запекании — маленькое.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: 2,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    trace: 'off',
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
