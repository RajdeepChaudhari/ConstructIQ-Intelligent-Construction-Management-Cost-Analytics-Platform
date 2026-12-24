import { describe, expect, it } from 'vitest';
import { rupeesToPaise } from './money.js';

describe('rupeesToPaise', () => {
  it('converts rupees into integer paise', () => {
    expect(rupeesToPaise(1234.5)).toBe(123450n);
    expect(rupeesToPaise(0.1)).toBe(10n);
  });
  it('rejects precision that cannot be represented as paise', () => {
    expect(() => rupeesToPaise(1.005)).toThrow(RangeError);
  });
  it('rejects values above the safe paise range', () => {
    expect(() => rupeesToPaise(Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
  });
});
