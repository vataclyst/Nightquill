import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: 'test/e2e', timeout: 45000, workers: 6, fullyParallel: true, reporter: [['list']], outputDir: 'test-results', expect: { timeout: 6000 }, use: { actionTimeout: 6000 } });
