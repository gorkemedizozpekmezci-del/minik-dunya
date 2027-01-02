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
    testTimeout: 300_000,
    include: ['{src,server/src}/**/*.test.ts'],
    coverage: {
      // What needs a worker or a canvas is tested in the browsers, see `e2e`.
      include: [
        'src/{sim,share,together,i18n,worlds}/**/*.ts',
        'server/src/{address,owner,points}.ts',
        'src/live/{clock,frame,host,chronicle,history}.ts',
        'src/sound/{beds,mixer,orchestra,synth,voices}.ts',
        'src/online/{line,stroke,host,patience}.ts',
        'src/app/{library,chart,groups,place}.ts',
        'src/view/{animals,art,camera,coats,creatures,details,dress,flight,flyers,ground,motion,palette,plants,surroundings,swimmers,tracks,turmoil}.ts',
      ],
      exclude: [
        '{src,server/src}/**/*.test.ts',
        'src/sim/{testing,golden}.ts',
        'src/together/testing.ts',
        'src/i18n/useI18n.ts',
      ],
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
