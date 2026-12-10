import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateExit, whaleImpact, truePnl, createClient, USDC_MINT } from '../index.mjs';
const SOL = 'So11111111111111111111111111111111111111112';
test('exit: no fee and symmetric pool', () => {
  assert.equal(simulateExit({ liquidityUsd: 2000, positionUsd: 1000 }).proceedsUsd, 500);
});
test('exit: fee reduces proceeds', () => {
  assert.ok(simulateExit({ liquidityUsd: 2000, positionUsd: 100, feeBps: 100 }).proceedsUsd < simulateExit({ liquidityUsd: 2000, positionUsd: 100 }).proceedsUsd);
});
test('whale impact and zero sale', () => {
  assert.equal(whaleImpact({ liquidityUsd: 2000, soldUsd: 1000 }).priceDropPct, 75);
  assert.equal(whaleImpact({ liquidityUsd: 2000, soldUsd: 0 }).priceDropPct, 0);
});
test('net PNL includes costs', () => {
  assert.equal(truePnl({ buyUsd: 100, sellUsd: 120, costsUsd: 3 }).netUsd, 17);
});
test('invalid inputs', () => {
  assert.throws(() => simulateExit({ liquidityUsd: 0, positionUsd: 10 }));
  assert.throws(() => whaleImpact({ liquidityUsd: 100, soldUsd: -1 }));
  assert.throws(() => truePnl({ buyUsd: NaN, sellUsd: 10 }));
});
test('client routes and quote base units', async () => {
  const urls = [];
  const client = createClient({ baseUrl: 'https://example.com', fetchImpl: async (url, opts) => { urls.push(url); assert.equal(opts.method, 'GET'); return { ok: true, json: async () => ({ ok: true }) }; } });
  await client.health(); await client.market(SOL); await client.newPools(); await client.sellQuote(SOL, '100000000');
  assert.deepEqual(urls.map(u => u.pathname), ['/health', '/market/' + SOL, '/new-pools', '/quote']);
  assert.equal(urls[3].searchParams.get('outputMint'), USDC_MINT);
  assert.equal(urls[3].searchParams.get('amount'), '100000000');
  assert.throws(() => client.sellQuote(SOL, '0'));
  assert.throws(() => client.market('bad'));
});
test('HTTP failure and unsafe base rejected', async () => {
  assert.throws(() => createClient({ baseUrl: 'http://example.com' }));
  const client = createClient({ baseUrl: 'https://example.com', fetchImpl: async () => ({ ok: false, status: 429 }) });
  await assert.rejects(client.health(), /429/);
});
