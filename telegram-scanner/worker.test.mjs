import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { jupiterReport, jupiterScan, parseScan, scanButtons, formatTelegram } from './worker.mjs';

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

test('bare CA and scan command parsed, extra input rejected', () => {
  assert.deepEqual(parseScan(mint), {address:mint});
  assert.deepEqual(parseScan('/scan '+mint), {address:mint});
  assert.deepEqual(parseScan('/scan '+mint+' extra'), {invalid:true});
  assert.deepEqual(parseScan('hello'), {});
});
test('freshness warning and unknown suspicious flag', () => {
  const now=Date.parse('2026-12-10T18:00:00Z');
  const output=jupiterReport({id:mint,updatedAt:'2026-12-10T16:00:00Z',holderCount:5,organicScore:0,audit:{mintAuthorityDisabled:false}},now);
  assert.match(output,/120 min old/);
  assert.match(output,/Fewer than 20/);
  assert.match(output,/Mint authority enabled/);
  assert.match(output,/Suspicious flag: Unknown/);
  assert.match(jupiterReport({id:mint},now),/freshness unknown/);
});
test('safe buttons use fixed domains', () => {
  const buttons=scanButtons(mint).inline_keyboard;
  assert.equal(buttons[0][1].url,'https://solscan.io/token/'+mint);
  assert.equal(scanButtons('https://bad.example'),undefined);
});
test('non-allowlisted user cannot scan even with valid webhook secret', async () => {
  const req=request('/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':'test-only'},body:JSON.stringify({message:{chat:{id:123,type:'private'},text:mint}})});
  const res=await worker.fetch(req,{WEBHOOK_SECRET:'test-only',PILOT_USER_IDS:'456'});
  assert.equal(await res.text(),'OK');
});

test('compact and full reports retain warnings and use same data', () => {
  const t={id:mint,name:'Mock',symbol:'MOCK',holderCount:5,organicScore:0,updatedAt:'2026-12-10T16:00:00Z'};
  const now=Date.parse('2026-12-10T18:00:00Z');
  const quick=jupiterReport(t,now,false);
  const full=jupiterReport(t,now,true);
  assert.ok(quick.length<full.length);
  assert.match(quick,/120 min old/);
  assert.match(quick,/Research warnings: 2/);
  assert.match(full,/Fewer than 20/);
  assert.deepEqual(parseScan('/scanfull '+mint),{address:mint,full:true});
});
test('community and copy buttons require no callback updates', () => {
  const b=scanButtons(mint).inline_keyboard.flat();
  assert.ok(b.some(x=>x.url==='https://t.me/LastBuckCommunity'));
  assert.ok(b.some(x=>x.copy_text?.text===mint));
  assert.ok(b.some(x=>x.copy_text?.text==='/scanfull '+mint));
  assert.ok(scanButtons(mint,true).inline_keyboard.flat().some(x=>x.copy_text?.text==='/scan '+mint));
});
test('Telegram HTML escapes untrusted token names and formats address', () => {
  const html=formatTelegram('Scanner\n<script>&<b>fake</b>\nCA: '+mint);
  assert.ok(html.includes('&lt;script&gt;&amp;&lt;b&gt;fake&lt;/b&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('<code>'+mint+'</code>'));
});
test('start message links to community for allowlisted user', async () => {
  const req=request('/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':'test-only'},body:JSON.stringify({message:{chat:{id:123,type:'private'},text:'/start'}})});
  const res=await worker.fetch(req,{WEBHOOK_SECRET:'test-only',PILOT_USER_IDS:'123'});
  const data=await res.json();
  assert.ok(data.reply_markup.inline_keyboard.flat().some(b=>b.url==='https://t.me/LastBuckCommunity'));
});

import {parseWallet,walletSummary,holderSummary,walletReport,runWallet} from './wallet.mjs';
test('wallet commands validate input',()=>{
  assert.equal(parseWallet('/wallet '+mint).invalid,false);
  assert.equal(parseWallet('/holders bad').invalid,true);
  assert.equal(parseWallet('/history '+mint+' extra').invalid,true);
  assert.equal(parseWallet('/scan '+mint),null);
});
test('wallet sums raw amounts across token accounts',()=>{
  const entry=amount=>({account:{data:{parsed:{info:{mint,tokenAmount:{amount,decimals:2}}}}}});
  const w=walletSummary(1500000000,[[entry('100')],[entry('25')]]);
  assert.equal(w.sol,'1.5');
  assert.equal(w.count,1);
  assert.match(w.rows[0],/1.25$/);
});
test('largest accounts share uses supply and rejects inconsistent snapshots',()=>{
  assert.equal(holderSummary({amount:'1000'},[{address:mint,amount:'250'}]).share,'25.00%');
  assert.throws(()=>holderSummary({amount:'100'},[{address:mint,amount:'250'}]));
});
test('history report explicitly limits scope',async()=>{
  const text=await walletReport('/history',mint,async(method,params)=>{
    assert.equal(method,'getSignaturesForAddress');assert.equal(params[1].limit,5);return [];
  });
  assert.match(text,/may omit associated token account activity/);
});
test('wallet missing key does not call provider',async()=>{
  assert.match(await runWallet('/wallet',mint,'',()=>{throw Error('must not fetch')}),/not configured/);
});
