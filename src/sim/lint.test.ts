import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { determinismRules } from '../../eslint.determinism.js';

const complaints = (code: string) =>
  new Linter().verify(code, {
    rules: determinismRules,
    languageOptions: { globals: { Date: 'readonly', performance: 'readonly' } },
  });

describe('the lint rules of the simulation', () => {
  it.each([
    'Math.random()',
    'Math.sin(1)',
    'Math.exp(1)',
    'Math.pow(2, 3)',
    'Math.hypot(3, 4)',
    'Math.sqrt(2)',
    'Math["random"]()',
    'const { random } = Math',
    'const chance = Math',
    '2 ** 0.5',
    'let x = 2; x **= 2',
    'Date.now()',
    'new Date()',
    'performance.now()',
    'crypto.getRandomValues(x)',
    'globalThis.Math.random()',
    '[1].toLocaleString()',
  ])('forbid %s', (code) => {
    expect(complaints(code)).not.toEqual([]);
  });

  it('allow whole numbers', () => {
    expect(complaints('Math.imul(3, Math.max(1, Math.trunc(7 / 2))) >>> 0')).toEqual([]);
  });
});
