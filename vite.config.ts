import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { QuizService, createQuizHandler, type Handler } from './server/api.ts';

/**
 * API вопросов прямо в `npm run dev` и `npm run preview`: тот же обработчик, что в боевом
 * server/index.ts. Ключи берутся из окружения или из .env.local — в сборку они не попадают.
 */
function quizApi(): Plugin {
  let handler: Handler | null = null;
  const use: Handler = (req, res, next) => (handler ? handler(req, res, next) : next?.());
  return {
    name: 'train-quiz-api',
    configResolved(config) {
      const env = { ...loadEnv(config.mode, config.root, ''), ...process.env };
      handler = createQuizHandler(new QuizService({ env }));
    },
    configureServer(server) {
      server.middlewares.use(use);
    },
    configurePreviewServer(server) {
      server.middlewares.use(use);
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  // относительные пути: сборку можно открыть из любой папки и встроить куда угодно
  base: './',
  plugins: [quizApi()],
  build: {
    target: 'es2022',
    // серверу вопросов картинки игры не нужны: их раздаёт dist/
    copyPublicDir: !isSsrBuild,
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
}));
