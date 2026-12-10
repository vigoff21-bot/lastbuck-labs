// LAST BUCK Scanner — limited pilot, Cloudflare Worker.
const SITE = 'https://lastbuck.lastbuck.workers.dev/intelligence.html';
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const usd = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? '$' + value.toLocaleString('en-US', {maximumFractionDigits: 2}) : 'Unavailable';
const clean = value => String(value ?? 'Unknown').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 60);
const reply = (chat, text) => Response.json({method:'sendMessage',chat_id:chat,text,link_preview_options:{is_disabled:true}});
const ok = () => new Response('OK');
const lastScan = new Map();
export function report(address, pairs, source = 'DEX Screener') {
  const matches = Array.isArray(pairs) ? pairs.filter(p => p?.chainId === 'solana' && p?.baseToken?.address === address) : [];
  matches.sort((a,b) => (b.liquidity?.usd ?? -1) - (a.liquidity?.usd ?? -1));
  const p = matches[0];
  if (!p) return 'No indexed base-token pool found. This does not establish safety or tradability.\n' + SITE;
  const liquidity = p.liquidity?.usd;
  let exit = 'Unavailable';
  if (typeof liquidity === 'number' && Number.isFinite(liquidity) && liquidity > 0) {
    const reserve = liquidity / 2;
    exit = '$100 → approx. ' + usd(reserve * (100 / (reserve + 100))) + ' before fees';
  }
  return [
    '🐸 LAST BUCK | EXIT RADAR BETA',
    clean(p.baseToken?.symbol) + ' · ' + clean(p.dexId),
    'CA: ' + address,
    'Largest indexed base-token pool by reported liquidity:',
    'Liquidity: ' + usd(liquidity),
    '24h volume: ' + usd(p.volume?.h24),
    'Market cap: ' + usd(p.marketCap),
    'Illustrative exit: ' + exit,
    'Model: symmetric constant-product pool; no fees, not a quote. May not fit this pool or bonding curve.',
    'Holder, mint/freeze, route and rug risks NOT checked.',
    'Source: ' + source + ' · retrieved ' + new Date().toISOString(),
    SITE
  ].join('\n');
}

// Temporary, password-protected setup page. Disable SETUP_ENABLED after registration.
const setupHeaders = {'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
async function setup(request, env, url) {
  const respond = (message, status=200) => new Response(message,{status,headers:{...setupHeaders,'content-type':'text/plain; charset=utf-8'}});
  if (env.SETUP_ENABLED !== 'true') return respond('Not found',404);
  if (!env.WEBHOOK_SECRET || !/^[A-Za-z0-9_-]{32,256}$/.test(env.WEBHOOK_SECRET) || !env.TELEGRAM_BOT_TOKEN) return respond('Setup secrets missing or invalid',503);
  if (request.method === 'GET') return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LAST BUCK setup</title><h1>LAST BUCK Scanner setup</h1><form method="post" action="/setup"><label>Webhook secret <input name="secret" type="password" required autocomplete="off"></label> <button type="submit">Activate webhook</button></form>',{headers:{...setupHeaders,'content-type':'text/html; charset=utf-8'}});
  if (request.method !== 'POST') return respond('Method not allowed',405);
  let secret;
  try { secret = (await request.formData()).get('secret'); } catch { return respond('Bad request',400); }
  if (secret !== env.WEBHOOK_SECRET) return respond('Forbidden',403);
  if (!url.hostname.endsWith('.workers.dev') || url.protocol !== 'https:') return respond('Use the production workers.dev URL',400);
  try {
    const response = await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/setWebhook',{
      method:'POST', headers:{'content-type':'application/json'}, redirect:'manual', signal:AbortSignal.timeout(8000),
      body:JSON.stringify({url:url.origin+'/webhook',secret_token:env.WEBHOOK_SECRET,allowed_updates:['message'],max_connections:1})
    });
    const data=await response.json();
    if (!response.ok || data.ok!==true) return respond('Telegram rejected setup. Check bot token and Worker URL.',502);
    return respond('WEBHOOK ACTIVE. Open your bot, send /id, add your ID to PILOT_USER_IDS, then delete SETUP_ENABLED.');
  } catch { return respond('Telegram setup failed. Check configuration and retry.',502); }
}


// Provider fallback is bounded to two requests per scan. No credentials sent.
export async function marketData(address, fetchImpl = fetch) {
  const status = [];
  const request = async (label, url) => {
    try {
      const res = await fetchImpl(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(4000),redirect:'manual'});
      status.push(label+' HTTP '+res.status);
      if (!res.ok) return null;
      return await res.json();
    } catch { status.push(label+' network/JSON error'); return null; }
  };
  const dex = await request('DEX Screener','https://api.dexscreener.com/token-pairs/v1/solana/'+address);
  if (Array.isArray(dex) && dex.some(p=>p?.chainId==='solana' && p?.baseToken?.address===address)) return {pairs:dex,source:'DEX Screener'};
  const gecko = await request('GeckoTerminal','https://api.geckoterminal.com/api/v2/networks/solana/tokens/'+address+'/pools?include=base_token,dex');
  const number = x => (typeof x==='number' || (typeof x==='string' && x.trim()!=='')) && Number.isFinite(Number(x)) && Number(x)>=0 ? Number(x) : null;
  if (Array.isArray(gecko?.data)) {
    const pairs = gecko.data.filter(p=>p?.relationships?.base_token?.data?.id==='solana_'+address).map(p=>{
      const a=p.attributes ?? {};
      const token=Array.isArray(gecko.included)?gecko.included.find(t=>t.id==='solana_'+address):null;
      return {chainId:'solana',baseToken:{address,symbol:token?.attributes?.symbol ?? 'Token'},dexId:p.relationships?.dex?.data?.id,liquidity:{usd:number(a.reserve_in_usd)},volume:{h24:number(a.volume_usd?.h24)},marketCap:number(a.market_cap_usd)};
    });
    if (pairs.length) return {pairs,source:'GeckoTerminal'};
  }
  if (Array.isArray(dex) || Array.isArray(gecko?.data)) return {pairs:[],source:'DEX Screener / GeckoTerminal',status};
  return {pairs:null,status};
}

export default { async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/setup') return setup(request,env,url);
  if (url.pathname === '/health' && request.method === 'GET') return Response.json({service:'LAST BUCK Scanner pilot V1.1', configured:Boolean(env.WEBHOOK_SECRET && env.TELEGRAM_BOT_TOKEN), pilotConfigured:Boolean(env.PILOT_USER_IDS), setupEnabled:env.SETUP_ENABLED === 'true'},{headers:{'cache-control':'no-store'}});
  if (url.pathname !== '/webhook' || request.method !== 'POST') return new Response('Not found', {status:404});
  if (!env.WEBHOOK_SECRET || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) return new Response('Forbidden', {status:403});
  let update;
  try { update = await request.json(); } catch { return new Response('Bad request', {status:400}); }
  const msg = update?.message;
  if (!msg || msg.from?.is_bot || msg.chat?.type !== 'private' || typeof msg.text !== 'string') return ok();
  const id = msg.chat.id;
  const allow = String(env.PILOT_USER_IDS ?? '').split(',').map(s=>s.trim()).filter(Boolean);
  if (env.SETUP_ENABLED === 'true' && msg.text.trim() === '/id') return reply(id,'Your Telegram chat ID: '+id);
  if (!allow.includes(String(id))) return ok();
  const [cmd, address, ...extra] = msg.text.trim().split(/\s+/);
  if (cmd === '/start' || cmd === '/help') return reply(id,'🐸 LAST BUCK Scanner — private pilot\nUse /scan SOLANA_TOKEN_ADDRESS\nRead-only research; no wallet connection.\n' + SITE);
  if (cmd !== '/scan') return ok();
  if (!ADDRESS.test(address ?? '') || extra.length) return reply(id,'Usage: /scan SOLANA_TOKEN_ADDRESS (base58 format)');
  const now = Date.now();
  if (lastScan.has(id) && now-lastScan.get(id)<15000) return reply(id,'Please wait 15 seconds before scanning again.');
  if (lastScan.size >= 1000) lastScan.clear();
  lastScan.set(id,now);
  try {
    const data = await marketData(address);
    if (data.pairs === null) return reply(id,'Market data unavailable. '+data.status.join(' | '));
    if (data.pairs.length === 0) return reply(id,'No matching indexed base-token pool returned. '+data.status.join(' | ')+'\n'+SITE);
    return reply(id,report(address,data.pairs,data.source));
  } catch { return reply(id,'Market data temporarily unavailable.'); }
}};
