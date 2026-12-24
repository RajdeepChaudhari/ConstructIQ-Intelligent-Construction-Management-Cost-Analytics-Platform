export function rupeesToPaise(value) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Amount must be a finite non-negative rupee value');
  const scaled = value * 100;
  const rounded = Math.round(scaled);
  if (!Number.isSafeInteger(rounded) || Math.abs(scaled - rounded) > 1e-7) {
    throw new RangeError('Amount must have at most two decimal places and fit in safe paise range');
  }
  return BigInt(rounded);
}
