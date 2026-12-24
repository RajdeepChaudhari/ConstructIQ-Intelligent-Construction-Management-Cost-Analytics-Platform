export function formatINRPaise(paise) {
  const value = BigInt(paise || 0);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const exactRupees = `${negative ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(exactRupees);
}
