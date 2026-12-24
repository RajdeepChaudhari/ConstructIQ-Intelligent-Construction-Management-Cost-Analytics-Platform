import test from 'node:test';
import assert from 'node:assert/strict';
import { rupeesToPaise } from '../src/money.js';

test('rupees convert to integer paise', () => {
  assert.equal(rupeesToPaise(1234.5), 123450n);
  assert.equal(rupeesToPaise(0.1), 10n);
});

test('invalid paise precision and unsafe amounts are rejected', () => {
  assert.throws(() => rupeesToPaise(1.005), RangeError);
  assert.throws(() => rupeesToPaise(Number.MAX_SAFE_INTEGER), RangeError);
});
