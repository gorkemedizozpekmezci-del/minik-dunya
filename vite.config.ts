import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths let the build run from any sub-path (e.g. GitHub Pages).
  base: './',
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  test: {
    // Long runs (`*.long.test.ts`) take a while on a busy machine. Coverage leaves them out, because
    // it makes the engine about ten times slower.
    testTimeout: 60_000,
    include: ['src/**/*.test.ts'],
    coverage: {
      // What needs a worker or a canvas is tested in the browsers, see `e2e`.
      include: [
        'src/{sim,share,i18n,worlds}/**/*.ts',
        'src/live/{clock,frame,host,chronicle,history}.ts',
        'src/app/{library,chart}.ts',
        'src/view/{camera,motion}.ts',
      ],
      exclude: ['src/**/*.test.ts', 'src/sim/{testing,golden}.ts', 'src/i18n/useI18n.ts'],
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
