// LAST BUCK SDK — read-only research utilities.
const amount = (name, value, positive = false) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (positive && value === 0)) throw new RangeError(`Invalid ${name}`);
  return value;
};
const mint = value => {
  if (typeof value !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) throw new TypeError('Invalid Solana address format');
  return value;
};
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export function simulateExit({ liquidityUsd, positionUsd, feeBps = 0 }) {
  const reserve = amount('liquidityUsd', liquidityUsd, true) / 2;
  const position = amount('positionUsd', positionUsd, true);
  const fee = amount('feeBps', feeBps);
  if (fee >= 10000) throw new RangeError('feeBps must be below 10000');
  const effective = position * (1 - fee / 10000);
  const proceedsUsd = reserve * (effective / (reserve + effective));
  return { proceedsUsd, shortfallUsd: position - proceedsUsd, shortfallPct: 100 * (1 - proceedsUsd / position) };
}
export function whaleImpact({ liquidityUsd, soldUsd }) {
  const reserve = amount('liquidityUsd', liquidityUsd, true) / 2;
  const sold = amount('soldUsd', soldUsd);
  const ratio = (reserve / (reserve + sold)) ** 2;
  return { priceRatio: ratio, priceDropPct: (1 - ratio) * 100 };
}
export function truePnl({ buyUsd, sellUsd, costsUsd = 0 }) {
  const totalCostUsd = amount('buyUsd', buyUsd, true) + amount('costsUsd', costsUsd);
  const netUsd = amount('sellUsd', sellUsd) - totalCostUsd;
  return { totalCostUsd, netUsd, returnPct: 100 * netUsd / totalCostUsd };
}
export function createClient({ baseUrl, fetchImpl = globalThis.fetch } = {}) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || base.pathname !== '/') throw new TypeError('Use an HTTPS gateway origin');
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch implementation required');
  async function get(path, signal) {
    const response = await fetchImpl(new URL(path, base), { method: 'GET', signal, redirect: 'error', credentials: 'omit' });
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    return response.json();
  }
  return Object.freeze({
    health: ({ signal } = {}) => get('/health', signal),
    market: (address, { signal } = {}) => get(`/market/${mint(address)}`, signal),
    newPools: ({ signal } = {}) => get('/new-pools', signal),
    sellQuote: (inputMint, rawAmount, { signal } = {}) => {
      mint(inputMint);
      if (inputMint === USDC_MINT || typeof rawAmount !== 'string' || !/^\d{1,20}$/.test(rawAmount) || BigInt(rawAmount) <= 0n || BigInt(rawAmount) > 18446744073709551615n) throw new RangeError('Invalid input mint or raw amount');
      return get('/quote?' + new URLSearchParams({ inputMint, outputMint: USDC_MINT, amount: rawAmount }), signal);
    }
  });
}
