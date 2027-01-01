import { describe, expect, it } from 'vitest';
import { GENES, SPECIES } from '../sim/index.ts';
import { POSES, drawnAnimal, dressPoses } from './animals.ts';
import { USUAL, coatIndex, eachCoat, furColors, mix, resize } from './coats.ts';

const brightness = (color: string) =>
  [1, 3, 5].reduce((sum, at) => sum + Number.parseInt(color.slice(at, at + 2), 16), 0);

describe('coats', () => {
  it('have an order of their own', () => {
    const seen: number[] = [];
    eachCoat((coat, index) => {
      expect(coatIndex(coat)).toBe(index);
      seen.push(index);
    });
    expect(seen).toHaveLength(GENES.shade * GENES.pattern * GENES.build);
  });

  it('get darker with every shade, but eyes and white parts stay', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    for (const species of SPECIES) {
      const { palette } = drawnAnimal(species);
      const colors = Array.from({ length: GENES.shade }, (_, shade) =>
        furColors(species, palette, shade),
      );
      const main = Object.keys(palette)[0] ?? '';
      const tones = colors.map((all) => brightness(all[main] ?? ''));
      expect(tones).toEqual(tones.toSorted((a, b) => b - a));
      expect(new Set(tones).size).toBe(GENES.shade);
      expect(colors[USUAL.shade]?.[main]).toBe(palette[main]);
      for (const all of colors) expect(all['k']).toBe(palette['k']);
    }
  });

  it('change the marks and the size, and every pixel has a color', () => {
    for (const species of SPECIES) {
      const colors = furColors(species, drawnAnimal(species).palette, 1);
      const size = (build: number) => dressPoses(species, true, 0, build).stand[0] ?? [];
      const widths = [0, 1, 2].map((build) => size(build)[0]?.length ?? 0);
      expect(widths).toEqual([(widths[1] ?? 0) - 1, widths[1], (widths[1] ?? 0) + 1]);
      for (const adult of [true, false]) {
        const plain = dressPoses(species, adult, 0, 1);
        for (let pattern = 1; pattern < GENES.pattern; pattern++) {
          const marked = dressPoses(species, adult, pattern, 1);
          for (const pose of POSES) {
            marked[pose].forEach((drawing, picture) => {
              const before = plain[pose][picture] ?? [];
              // The same animal, only with marks.
              expect(drawing.map((row) => row.replace(/[^.]/g, 'x'))).toEqual(
                before.map((row) => row.replace(/[^.]/g, 'x')),
              );
              expect(drawing).not.toEqual(before);
              const letters = new Set(drawing.join('').replaceAll('.', ''));
              for (const letter of letters) expect(colors[letter], letter).toBeDefined();
            });
          }
        }
      }
    }
  });

  it('leave a drawing with the usual size as it is', () => {
    const drawing = ['abc', 'def', 'ghi', 'jkl'];
    expect(resize(drawing, USUAL.build)).toBe(drawing);
    expect(resize(drawing, 0)).toEqual(['ac', 'gi', 'jl']);
    expect(resize(drawing, 2)).toEqual(['abbc', 'deef', 'deef', 'ghhi', 'jkkl']);
  });
});
