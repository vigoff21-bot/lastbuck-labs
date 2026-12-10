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


// V1.2: authenticated Jupiter token search, bounded cache and provider cooldown.
const tokenCache = new Map();
let jupiterBackoffUntil = 0;
let nextJupiterRequest = 0;
const metric = (v, suffix='') => typeof v==='number' && Number.isFinite(v) && v>=0 ? v.toLocaleString('en-US',{maximumFractionDigits:2})+suffix : 'Unavailable';
const authority = v => v===true?'Disabled':v===false?'Enabled':'Unknown';
export function jupiterReport(t) {
  const s=t.stats24h;
  const volume=typeof s?.buyVolume==='number' && typeof s?.sellVolume==='number' && s.buyVolume>=0 && s.sellVolume>=0 ? s.buyVolume+s.sellVolume:null;
  const price=typeof t.usdPrice==='number' && Number.isFinite(t.usdPrice) && t.usdPrice>=0 ? '$'+t.usdPrice.toPrecision(5) : 'Unavailable';
  const date=typeof t.updatedAt==='string' && Number.isFinite(Date.parse(t.updatedAt)) ? new Date(t.updatedAt).toISOString():'Unknown';
  return [
    '🐸 LAST BUCK | TOKEN SCANNER V1.2 BETA',
    clean(t.name)+' ('+clean(t.symbol)+')',
    'CA: '+t.id,
    'Price: '+price,
    'Market cap: '+usd(t.mcap),
    'Total liquidity: '+usd(t.liquidity),
    '24h volume: '+usd(volume),
    'Holders: '+metric(t.holderCount),
    'Organic score: '+metric(t.organicScore,'/100'),
    'Mint authority: '+authority(t.audit?.mintAuthorityDisabled),
    'Freeze authority: '+authority(t.audit?.freezeAuthorityDisabled),
    'Top holders: '+metric(t.audit?.topHoldersPercentage,'%'),
    'Developer share: '+metric(t.audit?.devBalancePercentage,'%'),
    'Jupiter verification: '+(t.isVerified===true?'Verified':t.isVerified===false?'Unverified':'Unknown'),
    'Suspicious flag: '+(t.audit?.isSus===true?'Flagged':'Not reported'),
    'Source: Jupiter Tokens API V2',
    'Provider updated: '+date,
    'Total liquidity is not an executable exit quote. Missing fields are unknown. No guarantee of safety.',
    SITE
  ].join('\n');
}
export async function jupiterScan(address, key, fetchImpl=fetch) {
  if (!key) return 'Jupiter API key missing. Configure JUPITER_API_KEY in Worker Secrets.';
  if (!ADDRESS.test(address)) return 'Invalid Solana address format.';
  const now=Date.now();
  const cached=tokenCache.get(address);
  if (cached && cached.until>now) return cached.text+'\nCached response (up to 60s).';
  if (now<jupiterBackoffUntil) return 'Jupiter temporarily rate limited. Try again in '+Math.ceil((jupiterBackoffUntil-now)/1000)+' seconds.';
  if (now < nextJupiterRequest) return 'Scanner is busy. Try again in one second.';
  nextJupiterRequest = now + 1000;
  try {
    const res=await fetchImpl('https://api.jup.ag/tokens/v2/search?query='+encodeURIComponent(address),{headers:{'x-api-key':key,accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(6000)});
    if (res.status===429) {
      const header=res.headers.get('retry-after');
      const numeric = header !== null && /^\d+$/.test(header);
      const currentTime = Date.now();
      const retryAt = numeric ? currentTime + Number(header) * 1000 : Date.parse(header);
      const reset = res.headers.get('x-ratelimit-reset');
      const resetAt = reset && /^\d+$/.test(reset) ? Number(reset) * 1000 : 0;
      jupiterBackoffUntil = Math.max(currentTime + 60000,
        Number.isSafeInteger(retryAt) ? retryAt : 0,
        Number.isSafeInteger(resetAt) ? resetAt : 0);
      const delay = jupiterBackoffUntil - currentTime;
      return 'Jupiter HTTP 429. Try again in '+Math.ceil(delay/1000)+' seconds.';
    }
    if (!res.ok) return 'Jupiter HTTP '+res.status+'. '+(res.status===401||res.status===403?'Check Worker API key and plan.':'Data unavailable.');
    const data=await res.json();
    if (!Array.isArray(data)) return 'Jupiter returned an unexpected response.';
    const token=data.find(t=>t?.id===address);
    const text=token?jupiterReport(token):'Token not found in Jupiter index. This does not establish safety or tradability.\n'+SITE;
    if (tokenCache.size>=200) tokenCache.clear();
    tokenCache.set(address,{text,until:Date.now()+60000});
    return text;
  } catch { return 'Jupiter network or response error. Try later.'; }
}

export default { async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/setup') return setup(request,env,url);
  if (url.pathname === '/health' && request.method === 'GET') return Response.json({service:'LAST BUCK Scanner pilot V1.2', jupiterConfigured:Boolean(env.JUPITER_API_KEY), configured:Boolean(env.WEBHOOK_SECRET && env.TELEGRAM_BOT_TOKEN), pilotConfigured:Boolean(env.PILOT_USER_IDS), setupEnabled:env.SETUP_ENABLED === 'true'},{headers:{'cache-control':'no-store'}});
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
    return reply(id,await jupiterScan(address,env.JUPITER_API_KEY));
  } catch { return reply(id,'Market data temporarily unavailable.'); }
}};
