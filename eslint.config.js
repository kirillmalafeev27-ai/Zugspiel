import js from '@eslint/js';
import ts from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default ts.config(
  { ignores: ['dist', 'dist-server', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  prettier,
  {
    files: ['**/*.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      eqeqeq: ['error', 'smart'],
    },
  },
  {
    // правило плана 0.4: цвета — только в палитре (белое — маска, а не цвет)
    files: ['src/**/*.ts'],
    ignores: ['src/config/palette.ts', 'src/app/debug.ts', 'src/app/board.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^(#(?!fff$|ffffff$)[0-9a-f]{3,8}$|rgba?[(]|hsla?[(])/i]',
          message: 'Цвета живут в src/config/palette.ts',
        },
      ],
    },
  },
  {
    // правило плана 0.3: логика — чистый TypeScript, без движка и без DOM
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['phaser', '../render/*', '../scenes/*', '../ui/*', '../art/*', '../audio/*'] },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'performance', 'localStorage'],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random' }],
    },
  },
);
