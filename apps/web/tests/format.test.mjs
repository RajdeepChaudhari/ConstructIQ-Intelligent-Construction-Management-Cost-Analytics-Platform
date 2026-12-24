import test from 'node:test';
import assert from 'node:assert/strict';
import { formatINRPaise } from '../src/format.js';

test('INR formatting preserves paise and Indian grouping for large values', () => {
  assert.equal(formatINRPaise('123456789012345678'), '₹1,23,45,67,89,01,23,456.78');
  assert.equal(formatINRPaise('1234'), '₹12.34');
  assert.equal(formatINRPaise(undefined), '₹0');
});

