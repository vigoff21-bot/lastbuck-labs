// LAST BUCK Scanner — limited pilot, Cloudflare Worker.
const SITE = 'https://lastbuck.lastbuck.workers.dev/intelligence.html';
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const usd = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? '$' + value.toLocaleString('en-US', {maximumFractionDigits: 2}) : 'Unavailable';
const clean = value => String(value ?? 'Unknown').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 60);
const reply = (chat, text) => Response.json({method:'sendMessage',chat_id:chat,text,link_preview_options:{is_disabled:true}});
const ok = () => new Response('OK');
const lastScan = new Map();
export function report(address, pairs) {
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
    'Source: DEX Screener · retrieved ' + new Date().toISOString(),
    SITE
  ].join('\n');
}
export default { async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== '/webhook' || request.method !== 'POST') return new Response('Not found', {status:404});
  if (!env.WEBHOOK_SECRET || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) return new Response('Forbidden', {status:403});
  let update;
  try { update = await request.json(); } catch { return new Response('Bad request', {status:400}); }
  const msg = update?.message;
  if (!msg || msg.from?.is_bot || msg.chat?.type !== 'private' || typeof msg.text !== 'string') return ok();
  const id = msg.chat.id;
  const allow = String(env.PILOT_USER_IDS ?? '').split(',').map(s=>s.trim()).filter(Boolean);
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
    const response = await fetch('https://api.dexscreener.com/tokens/v1/solana/' + address, {signal:AbortSignal.timeout(6000), redirect:'error'});
    if (!response.ok) return reply(id,'Market data unavailable. Try again later.');
    return reply(id,report(address,await response.json()));
  } catch { return reply(id,'Market data temporarily unavailable.'); }
}};
