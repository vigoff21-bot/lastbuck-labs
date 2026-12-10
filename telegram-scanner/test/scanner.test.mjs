import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';

const mint = 'So11111111111111111111111111111111111111112';
const other = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const env = { WEBHOOK_SECRET: 'test-only'.repeat(4), PILOT_USER_IDS: '123', JUPITER_API_KEY: 'test-only' };
function webhook(text, { id = 123, type = 'private', secret = env.WEBHOOK_SECRET } = {}) {
  return worker.fetch(new Request('https://example.test/webhook', {
    method: 'POST',
    headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: JSON.stringify({ message: { chat: { id, type }, text } })
  }), env);
}

// A fresh module models a new Worker instance with an empty in-memory cache.
let instance = 0;
async function freshScan() {
  const { jupiterScan } = await import('../worker.mjs?instance=' + ++instance);
  return jupiterScan;
}

test('disabled setup stays closed and health omits secret values', async () => {
  const get = path => worker.fetch(new Request('https://example.test' + path), env);
  assert.equal((await get('/setup')).status, 404);
  const health = await get('/health');
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await health.json(), {service:'LAST BUCK Scanner pilot V1.2', jupiterConfigured:true, configured:false, pilotConfigured:true, setupEnabled:false});
});

test('webhook checks its secret, chat type and pilot list before provider use', async t => {
  const provider = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected network request'); });
  assert.equal((await webhook('/scan ' + mint, { secret: 'wrong' })).status, 403);
  for (const options of [{id: 456}, {type: 'group'}]) {
    assert.equal(await (await webhook('/scan ' + mint, options)).text(), 'OK');
  }
  assert.match((await (await webhook('/scan bad')).json()).text, /Usage/);
  assert.equal(provider.mock.callCount(), 0);
});

test('private pilot command produces an exact-mint report and applies chat cooldown', async t => {
  const provider = t.mock.method(globalThis, 'fetch', (url, opts) => {
    assert.equal(new URL(url).searchParams.get('query'), mint);
    assert.equal(new URL(url).origin, 'https://api.jup.ag');
    assert.equal(opts.headers['x-api-key'], env.JUPITER_API_KEY);
    assert.equal(opts.redirect, 'manual');
    return Response.json([{id: other, symbol: 'WRONG'}, {id: mint, symbol: 'SOL', name: 'Wrapped SOL'}]);
  });
  const reply = await (await webhook('/scan ' + mint)).json();
  assert.equal(reply.chat_id, 123);
  assert.match(reply.text, /Wrapped SOL/);
  assert.doesNotMatch(reply.text, /WRONG/);
  assert.match(reply.text, /Total liquidity: Unavailable/);
  assert.match((await (await webhook('/scan ' + other)).json()).text, /15 seconds/);
  assert.equal(provider.mock.callCount(), 1);
});

test('cache hits skip upstream and distinct mints share an instance pacing limit', async t => {
  let now = Date.UTC(2026, 11, 10);
  t.mock.method(Date, 'now', () => now);
  const scan = await freshScan();
  let calls = 0;
  const provider = () => { calls++; return Response.json([]); };
  assert.match(await scan(mint, 'test', provider), /not found/);
  assert.match(await scan(mint, 'test', provider), /Cached/);
  assert.match(await scan(other, 'test', provider), /busy/);
  now += 1000;
  assert.match(await scan(other, 'test', provider), /not found/);
  now += 60000;
  assert.doesNotMatch(await scan(mint, 'test', provider), /Cached/);
  assert.equal(calls, 3);
});

for (const kind of ['seconds', 'date', 'reset', 'malformed']) {
  test('HTTP 429 cooldown handles ' + kind + ' and makes no immediate retry', async t => {
    let now = Date.UTC(2026, 11, 10);
    t.mock.method(Date, 'now', () => now);
    const scan = await freshScan();
    const headers = kind === 'reset' ? {'x-ratelimit-reset': String(now / 1000 + 90)} :
      {'retry-after': {seconds:'90', date:new Date(now + 90000).toUTCString(), malformed:'invalid'}[kind]};
    const wait = kind === 'malformed' ? 60 : 90;
    let calls = 0;
    const provider = () => ++calls === 1 ? new Response(null, {status:429, headers}) : Response.json([]);
    assert.match(await scan(mint, 'test', provider), new RegExp(wait + ' seconds'));
    now += wait * 1000 - 1;
    assert.match(await scan(other, 'test', provider), /rate limited/);
    assert.equal(calls, 1);
    now++;
    assert.match(await scan(other, 'test', provider), /not found/);
    assert.equal(calls, 2);
  });
}

test('provider failures produce a bounded diagnostic without exposing the response body', async () => {
  for (const [response, expected] of [
    [() => new Response('private response body', {status:401}), /HTTP 401/],
    [() => Response.json({}), /unexpected response/],
    [() => { throw Error('private response body'); }, /network or response error/]
  ]) {
    const scan = await freshScan();
    const result = await scan(mint, 'test', response);
    assert.match(result, expected);
    assert.doesNotMatch(result, /private response body/);
  }
});
