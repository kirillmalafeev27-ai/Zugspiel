import { defineConfig } from 'vitest/config';

export default defineConfig({
  // относительные пути: сборку можно открыть из любой папки и встроить куда угодно
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    assetsInlineLimit: 4096,
    rolldownOptions: {
      output: {
        manualChunks: (id: string) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
      },
    },
  },
  test: {
    include: ['tests/*.test.ts'],
    environment: 'node',
    // тысяча полей и сотни раундов ботами на занятой машине дольше обычных пяти секунд
    testTimeout: 40_000,
  },
});
