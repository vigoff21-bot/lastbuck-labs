import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { jupiterReport, jupiterScan } from './worker.mjs';

const origin = 'https://example.workers.dev';
const mint = 'So11111111111111111111111111111111111111112';
const request = (path, init) => new Request(origin + path, init);

test('health reports presence, never secret values', async () => {
  const res = await worker.fetch(request('/health'), { JUPITER_API_KEY: 'test-only', WEBHOOK_SECRET: 'test-only', TELEGRAM_BOT_TOKEN: 'test-only' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.jupiterConfigured, true);
  assert.equal(data.configured, true);
  assert.equal(data.setupEnabled, false);
  assert.ok(!JSON.stringify(data).includes('test-only'));
});
test('setup disabled by default', async () => {
  assert.equal((await worker.fetch(request('/setup'), {})).status, 404);
});
test('invalid webhook authentication rejected', async () => {
  const res = await worker.fetch(request('/webhook', { method: 'POST', body: '{}' }), { WEBHOOK_SECRET: 'test-only' });
  assert.equal(res.status, 403);
});
test('missing Jupiter fields are not treated as known values', () => {
  const output = jupiterReport({ id: mint, name: 'Test', symbol: 'TEST' });
  assert.match(output, /Holders: Unavailable/);
  assert.match(output, /Mint authority: Unknown/);
  assert.match(output, /Provider updated: Unknown/);
});
test('missing Jupiter key blocks request', async () => {
  const result = await jupiterScan(mint, '', () => { throw Error('Must not fetch'); });
  assert.match(result, /Jupiter API key missing/);
});
test('Jupiter exact address match and cache', async () => {
  let calls = 0;
  const fakeFetch = async (url, opts) => {
    calls++;
    assert.equal(new URL(url).searchParams.get('query'), mint);
    assert.equal(opts.headers['x-api-key'], 'test-only');
    return Response.json([{id:'different',symbol:'WRONG'}, {id:mint,name:'Mock',symbol:'MOCK',mcap:1000,holderCount:42}]);
  };
  assert.match(await jupiterScan(mint,'test-only',fakeFetch), /Holders: 42/);
  assert.match(await jupiterScan(mint,'test-only',fakeFetch), /Cached response/);
  assert.equal(calls,1);
});
