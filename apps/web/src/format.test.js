import { describe, expect, it } from 'vitest';
import { formatINRPaise } from './format.js';

describe('formatINRPaise', () => {
  it('keeps large paise amounts precise and uses Indian digit grouping', () => {
    expect(formatINRPaise('123456789012345678')).toContain('1,23,45,67,89,01,23,456.78');
  });
  it('formats zero and missing values', () => {
    expect(formatINRPaise(0)).toContain('0');
    expect(formatINRPaise(undefined)).toContain('0');
  });
  it('retains paise for small transactions', () => {
    expect(formatINRPaise('1234')).toContain('12.34');
  });
});
