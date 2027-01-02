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
    expect(createI18n('tr').t('card.age', { age: 1000 })).toBe('yaşı 1.000');
    expect(createI18n('en').t('card.age', { age: 1000 })).toBe('age 1,000');
    expect(createI18n('en').t('ending.age', { name: 'Pamuk' })).toBe(
      'Pamuk died after a long life.',
    );
    expect(createI18n('en').t('card.age')).toBe('age {age}');
  });
});

describe('how long ago something was', () => {
  it('is told in the largest unit that fits', () => {
    const [tr, en] = [createI18n('tr'), createI18n('en')];
    const minute = 60_000;
    // The clock of the other one may be a little ahead.
    for (const time of [-5000, 0, 59_000])
      expect([tr.ago(time), en.ago(time)]).toEqual(['şimdi', 'now']);
    expect(tr.ago(3 * minute)).toBe('3 dakika önce');
    expect(en.ago(119 * minute)).toBe('1 hour ago');
    expect(tr.ago(30 * 60 * minute)).toBe('dün');
    expect(en.ago(9 * 24 * 60 * minute)).toBe('9 days ago');
  });
});

describe('detectLanguage', () => {
  it('uses Turkish for Turkish browsers and English for everyone else', () => {
    expect(detectLanguage(['tr-TR', 'en'])).toBe('tr');
    expect(detectLanguage(['de-DE', 'tr'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });
});
