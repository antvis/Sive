import BigNumber from 'bignumber.js';

// Keep BIGINT and DECIMAL values precise until a consumer explicitly needs a JS number.
export function finiteNumber(value: unknown) {
  if (!['number', 'string', 'bigint'].includes(typeof value)) return null;
  const number = new BigNumber(String(value));
  return number.isFinite() ? number : null;
}
