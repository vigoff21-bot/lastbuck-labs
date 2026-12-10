import { parseWallet, runWallet } from './wallet.mjs';
// LAST BUCK Scanner — limited pilot, Cloudflare Worker.
const SITE = 'https://lastbuck.lastbuck.workers.dev/intelligence.html';
const COMMUNITY = 'https://t.me/LastBuckCommunity';
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const usd = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? '$' + value.toLocaleString('en-US', {maximumFractionDigits: 2}) : 'Unavailable';
const clean = value => String(value ?? 'Unknown').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 60);
const reply = (chat, text, markup, html=false) => Response.json({method:'sendMessage',chat_id:chat,text,link_preview_options:{is_disabled:true},...(markup?{reply_markup:markup}:{}),...(html?{parse_mode:'HTML'}:{})});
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
const metric = (v, suffix='') => typeof v==='number' && Number.isFinite(v) && v>=0 ? v.toLocaleString('en-US',{maximumFractionDigits:2})+suffix : 'Unavailable';
const authority = v => v===true?'Disabled':v===false?'Enabled':'Unknown';
export function parseScan(text) {
  const parts=String(text ?? '').trim().split(/\s+/);
  if(parts.length===1 && ADDRESS.test(parts[0])) return {address:parts[0]};
  if(parts[0]==='/scan'||parts[0]==='/scanfull') return parts.length===2 && ADDRESS.test(parts[1]) ? {address:parts[1],...(parts[0]==='/scanfull'?{full:true}:{})} : {invalid:true};
  return {};
}
export function scanButtons(address, full=false) {
  if(!ADDRESS.test(address ?? '')) return undefined;
  return {inline_keyboard:[
    [{text:'📈 Chart',url:'https://dexscreener.com/solana/'+address},{text:'🔎 Solscan',url:'https://solscan.io/token/'+address}],
    [{text:'🐸 Intelligence',url:SITE},{text:'📋 Copy CA',copy_text:{text:address}}],
    [{text:full?'📋 Copy quick command':'📋 Copy full command',copy_text:{text:(full?'/scan ':'/scanfull ')+address}}],
    [{text:'👑 LAST BUCK Community',url:COMMUNITY}]
  ]};
}
export function jupiterReport(t, now=Date.now(), full=true) {
  const s=t.stats24h;
  const volume=typeof s?.buyVolume==='number' && typeof s?.sellVolume==='number' && s.buyVolume>=0 && s.sellVolume>=0 ? s.buyVolume+s.sellVolume:null;
  const price=typeof t.usdPrice==='number' && Number.isFinite(t.usdPrice) && t.usdPrice>=0 ? '$'+t.usdPrice.toPrecision(5) : 'Unavailable';
  const stamp=typeof t.updatedAt==='string'?Date.parse(t.updatedAt):NaN;
  const date=Number.isFinite(stamp)?new Date(stamp).toISOString():'Unknown';
  const age=Number.isFinite(stamp)&&stamp<=now?Math.floor((now-stamp)/60000):null;
  const freshness=age===null?'⚠️ Data freshness unknown':age>=15?'⚠️ Provider data is '+age+' min old — verify before using.':'Provider updated '+age+' min ago';
  const a=t.audit;
  const notes=[];
  if(a?.mintAuthorityDisabled===false) notes.push('• Mint authority enabled: supply may be increased.');
  if(a?.freezeAuthorityDisabled===false) notes.push('• Freeze authority enabled: accounts may be frozen.');
  if(a?.isSus===true) notes.push('• Jupiter reports a suspicious flag.');
  if(typeof a?.topHoldersPercentage==='number'&&a.topHoldersPercentage>=50) notes.push('• Reported top-holder share ≥50%; inspect ownership.');
  if(typeof t.holderCount==='number'&&t.holderCount<20) notes.push('• Fewer than 20 reported holders; distribution is very limited.');
  if(typeof t.organicScore==='number'&&t.organicScore<20) notes.push('• Organic score below 20; provider suggests low organic activity.');
  if(!notes.length) notes.push('• No configured warning triggered; this is not a safety check.');
  if(!full) return [
    '🐸 LAST BUCK | SCANNER V1.5 BETA',
    clean(t.name)+' ('+clean(t.symbol)+')',
    'CA: '+t.id,
    '',
    '📊 MARKET',
    'Price: '+price,
    'MCap: '+usd(t.mcap)+'  |  Liq: '+usd(t.liquidity),
    '24h volume: '+usd(volume),
    '',
    '🐋 DISTRIBUTION',
    'Holders: '+metric(t.holderCount)+'  |  Organic: '+metric(t.organicScore,'/100'),
    'Top holders: '+metric(a?.topHoldersPercentage,'%')+'  |  Dev: '+metric(a?.devBalancePercentage,'%'),
    '',
    '🛡️ CHECKS',
    'Mint: '+authority(a?.mintAuthorityDisabled)+'  |  Freeze: '+authority(a?.freezeAuthorityDisabled),
    'Suspicious flag: '+(a?.isSus===true?'Flagged':a?.isSus===false?'False (provider)':'Unknown'),
    '⚠️ Research warnings: '+(notes[0].startsWith('• No configured')?'0':notes.length)+' (see full report)',
    freshness,
    '',
    'Source: Jupiter · Not an audit or exit quote.',
    'For details, copy full command, paste and send.'
  ].join('\n');
  return [
    '🐸 LAST BUCK | SCANNER V1.5 BETA',
    '━━━━━━━━━━━━━━━━━━',
    clean(t.name)+' ('+clean(t.symbol)+')',
    'CA: '+t.id,
    '',
    '📊 MARKET',
    'Price: '+price,
    'Market cap: '+usd(t.mcap),
    'Total liquidity: '+usd(t.liquidity),
    '24h volume: '+usd(volume),
    '',
    '🐋 DISTRIBUTION',
    'Holders: '+metric(t.holderCount),
    'Top holders: '+metric(a?.topHoldersPercentage,'%'),
    'Developer share: '+metric(a?.devBalancePercentage,'%'),
    'Organic score: '+metric(t.organicScore,'/100'),
    '',
    '🛡️ AUTHORITY & FLAGS',
    'Mint authority: '+authority(a?.mintAuthorityDisabled),
    'Freeze authority: '+authority(a?.freezeAuthorityDisabled),
    'Jupiter verification: '+(t.isVerified===true?'Verified':t.isVerified===false?'Unverified':'Unknown'),
    'Suspicious flag: '+(a?.isSus===true?'Flagged':a?.isSus===false?'False (provider)':'Unknown'),
    '',
    '⚠️ RESEARCH NOTES',
    ...notes,
    freshness,
    'Provider updated: '+date,
    'Source: Jupiter Tokens API V2',
    '',
    'Heuristic notes, not an audit. Total liquidity is not an executable quote. No guarantee of safety.'
  ].join('\n');
}
export async function jupiterScan(address, key, fetchImpl=fetch, full=true) {
  if (!key) return 'Jupiter API key missing. Configure JUPITER_API_KEY in Worker Secrets.';
  if (!ADDRESS.test(address)) return 'Invalid Solana address format.';
  const now=Date.now();
  const cached=tokenCache.get(address);
  if (cached && cached.until>now) return (cached.token?jupiterReport(cached.token,now,full):cached.text)+'\nCached response (up to 60s).';
  if (now<jupiterBackoffUntil) return 'Jupiter temporarily rate limited. Try again in '+Math.ceil((jupiterBackoffUntil-now)/1000)+' seconds.';
  try {
    const res=await fetchImpl('https://api.jup.ag/tokens/v2/search?query='+encodeURIComponent(address),{headers:{'x-api-key':key,accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(6000)});
    if (res.status===429) {
      const header=res.headers.get('retry-after');
      const seconds=header && /^\d+$/.test(header)?Number(header):0;
      const date=header?Date.parse(header):NaN;
      const delay=Math.max(60000,seconds*1000,Number.isFinite(date)?date-Date.now():0);
      jupiterBackoffUntil=Date.now()+delay;
      return 'Jupiter HTTP 429. Try again in '+Math.ceil(delay/1000)+' seconds.';
    }
    if (!res.ok) return 'Jupiter HTTP '+res.status+'. '+(res.status===401||res.status===403?'Check Worker API key and plan.':'Data unavailable.');
    const data=await res.json();
    if (!Array.isArray(data)) return 'Jupiter returned an unexpected response.';
    const token=data.find(t=>t?.id===address);
    const text=token?jupiterReport(token,Date.now(),full):'Token not found in Jupiter index. This does not establish safety or tradability.\n'+SITE;
    if (tokenCache.size>=200) tokenCache.clear();
    tokenCache.set(address,{text,token,until:Date.now()+60000});
    return text;
  } catch { return 'Jupiter network or response error. Try later.'; }
}


export function formatTelegram(text) {
  const escape = v => String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return text.split('\n').map((line,i)=>{
    if(i===0 || /^(📊|🐋|🛡️|⚠️ RESEARCH NOTES)/u.test(line)) return '<b>'+escape(line)+'</b>';
    if(line.startsWith('CA: ')) return '<code>'+escape(line.slice(4))+'</code>';
    return escape(line);
  }).join('\n');
}

export default { async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/setup') return setup(request,env,url);
  if (url.pathname === '/health' && request.method === 'GET') return Response.json({service:'LAST BUCK Scanner pilot V1.5', heliusConfigured:Boolean(env.HELIUS_API_KEY), jupiterConfigured:Boolean(env.JUPITER_API_KEY), configured:Boolean(env.WEBHOOK_SECRET && env.TELEGRAM_BOT_TOKEN), pilotConfigured:Boolean(env.PILOT_USER_IDS), setupEnabled:env.SETUP_ENABLED === 'true'},{headers:{'cache-control':'no-store'}});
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
  const cmd=msg.text.trim();
  if (cmd==='/start'||cmd==='/help') return reply(id,'🐸 LAST BUCK Scanner V1.5 — private pilot\nPaste a Solana token address or use /scan ADDRESS for a quick view.\n/scanfull ADDRESS — detailed report.\n/wallet ADDRESS — SOL & token balances.\n/holders MINT — largest token accounts.\n/history ADDRESS — recent signatures.\n/dev ADDRESS — supplied address review.\nRead-only research; no wallet connection.',{inline_keyboard:[[{text:'🐸 Intelligence',url:SITE},{text:'👑 Community',url:COMMUNITY}]]});
  const wallet=parseWallet(cmd);
  const {address,invalid,full=false}=wallet??parseScan(cmd);
  if(invalid) return reply(id,'Use /wallet ADDRESS, /holders MINT, /history ADDRESS, /dev ADDRESS, /scan ADDRESS or /scanfull ADDRESS.');
  if(!address) return ok();
  const now = Date.now();
  if (lastScan.has(id) && now-lastScan.get(id)<15000) return reply(id,'Please wait 15 seconds before scanning again.');
  if (lastScan.size >= 1000) lastScan.clear();
  lastScan.set(id,now);
  try {
    if(wallet){
      const result=await runWallet(wallet.cmd,address,env.HELIUS_API_KEY);
      const success=result.startsWith('🐸 LAST BUCK |');
      const buttons={inline_keyboard:[[{text:'🔎 Solscan',url:'https://solscan.io/'+(wallet.cmd==='/holders'?'token/':'account/')+address},{text:'📋 Copy address',copy_text:{text:address}}],[{text:'👑 LAST BUCK Community',url:COMMUNITY}]]};
      return reply(id,success?formatTelegram(result):result,success?buttons:undefined,success);
    }
    const result=await jupiterScan(address,env.JUPITER_API_KEY,fetch,full);
    const success=result.startsWith('🐸 LAST BUCK | SCANNER');
    return reply(id,success?formatTelegram(result):result,success?scanButtons(address,full):undefined,success);
  } catch { return reply(id,'Market data temporarily unavailable.'); }
}};
