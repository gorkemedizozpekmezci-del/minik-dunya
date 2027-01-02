import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import { determinismRules } from './eslint.determinism.js';

/** Forbids imports from outer layers, and from libraries. */
const only = (allowed, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ regex: `^(?!${allowed})`, message }] }],
});

export default defineConfig([
  globalIgnores(['**/dist', 'coverage', 'test-results', 'playwright-report', '**/.wrangler']),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/**/*.tsx'],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    files: ['src/sim/**/*.ts'],
    ignores: ['src/sim/**/*.test.ts', 'src/sim/testing.ts'],
    rules: { ...determinismRules, ...only('\\./', 'The simulation depends on nothing else.') },
  },
  {
    files: ['src/{worlds,live}/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: only('\\./|\\.\\./sim/', 'Worlds and the worker only know the simulation.'),
  },
  {
    files: ['src/view/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: only('\\./|\\.\\./(sim|live)/', 'The drawing knows nothing about the controls.'),
  },
  {
    files: ['src/sound/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: only('\\./|\\.\\./(sim|view)/', 'The sounds know nothing about the controls.'),
  },
  {
    files: ['src/together/**/*.ts'],
    ignores: ['src/**/*.test.ts', 'src/together/testing.ts'],
    rules: only('\\./|\\.\\./(sim|share)/|zod$', 'A shared world knows no screen and no network.'),
  },
  {
    files: ['src/online/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: only(
      '\\./|\\.\\./(sim|live|together)/|zustand/vanilla$',
      'A visit knows nothing about the controls.',
    ),
  },
  {
    files: ['src/share/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: only('\\./|\\.\\./(sim|live|worlds)/|zod$', 'Saved data only knows the world.'),
  },
]);
