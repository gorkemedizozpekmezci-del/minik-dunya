import { describe, expect, it } from 'vitest';
import { catalogs, createI18n, detectLanguage, type MessageKey } from './index.ts';

const placeholders = (message: string) => (message.match(/\{\w+\}/g) ?? []).toSorted();

describe('messages', () => {
  it('use the same placeholders in every language', () => {
    for (const key of Object.keys(catalogs.tr) as MessageKey[]) {
      expect(placeholders(catalogs.en[key]), key).toEqual(placeholders(catalogs.tr[key]));
    }
  });

  it('fill in placeholders, with numbers as the language writes them', () => {
    expect(createI18n('tr').t('card.age', { years: 1000 })).toBe('1.000 yaşında');
    expect(createI18n('en').t('card.age', { years: 1000 })).toBe('age 1,000');
    expect(createI18n('en').t('ending.age', { name: 'Pamuk' })).toBe(
      'Pamuk died after a long life.',
    );
    expect(createI18n('en').t('card.age')).toBe('age {years}');
  });
});

describe('detectLanguage', () => {
  it('uses Turkish for Turkish browsers and English for everyone else', () => {
    expect(detectLanguage(['tr-TR', 'en'])).toBe('tr');
    expect(detectLanguage(['de-DE', 'tr'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });
});
