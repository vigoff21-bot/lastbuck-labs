// Read-only Helius RPC, private pilot. No signing or transaction submission.
const ADDRESS=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const PROGRAMS=['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const METHODS=new Set(['getBalance','getTokenAccountsByOwner','getTokenLargestAccounts','getTokenSupply','getSignaturesForAddress']);
const cache=new Map();
let backoff=0;
const raw=v=>typeof v==='string'&&/^\d{1,30}$/.test(v)?BigInt(v):null;
const short=v=>v.slice(0,8)+'…'+v.slice(-6);
const decimals=(n,d)=>{
  if(typeof n!=='bigint'||!Number.isInteger(d)||d<0||d>255)return 'Unknown';
  const s=n.toString().padStart(d+1,'0');
  return d?s.slice(0,-d)+'.'+(s.slice(-d).replace(/0+$/,'').slice(0,8)||'0'):s;
};
export function parseWallet(text){
  const [cmd,address,...extra]=String(text??'').trim().split(/\s+/);
  if(!['/wallet','/holders','/history','/dev'].includes(cmd))return null;
  return {cmd,address,invalid:!ADDRESS.test(address??'')||extra.length>0};
}
export function createRpc(key,fetchImpl=fetch){
  return async(method,params)=>{
    if(!key)throw Error('Helius not configured');
    if(!METHODS.has(method))throw Error('Unsupported RPC');
    if(Date.now()<backoff)throw Error('Helius rate limited; try later');
    const url=new URL('https://mainnet.helius-rpc.com/');
    url.searchParams.set('api-key',key);
    let response;
    try{response=await fetchImpl(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),redirect:'manual',signal:AbortSignal.timeout(4500)});}
    catch{throw Error('Helius network unavailable');}
    if(response.status===429){
      const h=response.headers.get('retry-after');
      const n=h&&/^\d+$/.test(h)?Number(h)*1000:Date.parse(h)-Date.now();
      backoff=Date.now()+Math.max(60000,Number.isFinite(n)?n:0);
      throw Error('Helius rate limited; try later');
    }
    if(!response.ok)throw Error('Helius HTTP '+response.status);
    const j=await response.json().catch(()=>null);
    if(j?.error||!j||!Object.hasOwn(j,'result'))throw Error('Helius RPC result unavailable');
    return j.result;
  };
}
export function walletSummary(balance,groups){
  const amounts=new Map();
  let malformed=0;
  for(const g of groups)for(const item of g){
    const i=item?.account?.data?.parsed?.info;
    const a=raw(i?.tokenAmount?.amount),d=i?.tokenAmount?.decimals;
    if(!ADDRESS.test(i?.mint??'')||a===null||!Number.isInteger(d)||d<0||d>255){malformed++;continue;}
    if(a===0n)continue;
    const existing=amounts.get(i.mint);
    if(existing&&existing.d!==d){malformed++;continue;}
    amounts.set(i.mint,{a:(existing?.a??0n)+a,d});
  }
  return {sol:Number.isSafeInteger(balance)&&balance>=0?decimals(BigInt(balance),9):'Unknown',count:amounts.size,malformed,rows:[...amounts.entries()].sort(([a],[b])=>a.localeCompare(b)).slice(0,5).map(([m,v])=>short(m)+': '+decimals(v.a,v.d))};
}
export function holderSummary(supply,accounts){
  const total=raw(supply?.amount);
  if(total===null||total===0n||!Array.isArray(accounts))throw Error('Token supply or accounts unavailable');
  const top=accounts.slice(0,20).map(x=>({address:x?.address,a:raw(x?.amount)}));
  if(top.some(x=>x.a===null||!ADDRESS.test(x.address??'')))throw Error('Invalid account data');
  const pct=a=>(Number(a*10000n/total)/100).toFixed(2)+'%';
  const sum=top.reduce((a,x)=>a+x.a,0n);
  if(sum>total)throw Error('Supply and account snapshots inconsistent');
  return {count:top.length,share:pct(sum),rows:top.slice(0,5).map(x=>short(x.address)+': '+pct(x.a))};
}
export async function walletReport(cmd,address,rpc){
  const head='🐸 LAST BUCK | '+(cmd==='/holders'?'HOLDER ACCOUNTS':cmd==='/history'?'ADDRESS HISTORY':cmd==='/dev'?'DEV ADDRESS REVIEW':'WALLET SNAPSHOT')+'\nCA: '+address+'\n';
  const source='\n\nSource: Helius RPC · confirmed commitment\nRetrieved: '+new Date().toISOString();
  if(cmd==='/wallet'||cmd==='/dev'){
    const [b,...results]=await Promise.all([rpc('getBalance',[address,{commitment:'confirmed'}]),...PROGRAMS.map(programId=>rpc('getTokenAccountsByOwner',[address,{programId},{encoding:'jsonParsed',commitment:'confirmed'}]))]);
    if(results.some(r=>!Array.isArray(r?.value)))throw Error('Token accounts unavailable');
    const groups=results.map(r=>r.value);
    const w=walletSummary(b?.value,groups);
    return head+'\n💼 BALANCES\nSOL: '+w.sol+'\nDistinct nonzero token mints: '+w.count+'\n'+(w.rows.join('\n')||'No nonzero parsed balances')+'\nUp to 5 mints, alphabetical; includes SPL and Token-2022. No USD valuation.'+(w.malformed?'\nSome entries could not be parsed: '+w.malformed:'')+(cmd==='/dev'?'\nUser-supplied address; creator identity not verified.':'')+source;
  }
  if(cmd==='/holders'){
    const [s,a]=await Promise.all([rpc('getTokenSupply',[address,{commitment:'confirmed'}]),rpc('getTokenLargestAccounts',[address,{commitment:'confirmed'}])]);
    const h=holderSummary(s?.value,a?.value);
    return head+'\n🐋 CONCENTRATION\nTop '+h.count+' token accounts: '+h.share+' of reported supply\n'+h.rows.join('\n')+'\nThese are token accounts, NOT unique owners. Pools and vaults may be included. Not an audit.'+source;
  }
  if(cmd==='/history'){
    const a=await rpc('getSignaturesForAddress',[address,{limit:5,commitment:'confirmed'}]);
    if(!Array.isArray(a))throw Error('History unavailable');
    const lines=a.slice(0,5).map(x=>{
      const stamp=Number.isFinite(x.blockTime)?new Date(x.blockTime*1000).toISOString().slice(0,16).replace('T',' ')+' UTC':'Time unknown';
      const sig=typeof x.signature==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(x.signature)?short(x.signature):'Unknown signature';
      return (x.err?'❌':'•')+' '+stamp+' · '+sig;
    });
    return head+'\n🕒 RECENT ACTIVITY\n'+(lines.join('\n')||'No signatures returned')+'\nOnly latest 5 transactions referencing this address; may omit associated token account activity.'+source;
  }
  throw Error('Unsupported command');
}
export async function runWallet(cmd,address,key,fetchImpl=fetch){
  if(!key)return 'Helius is not configured. Add HELIUS_API_KEY to Worker Secrets.';
  if(!ADDRESS.test(address)||!['/wallet','/dev','/holders','/history'].includes(cmd))return 'Invalid address or command.';
  const id=cmd+':'+address, hit=cache.get(id);
  if(hit&&hit.until>Date.now())return hit.text+'\nCached response (up to 60s).';
  try{
    const text=await walletReport(cmd,address,createRpc(key,fetchImpl));
    if(cache.size>=100)cache.clear();
    cache.set(id,{text,until:Date.now()+60000});
    return text;
  }catch(e){return 'Wallet data unavailable: '+(e instanceof Error&&/^(Helius HTTP \d{3}|Helius rate limited; try later|Helius network unavailable|Helius RPC result unavailable|Token accounts unavailable|Token supply or accounts unavailable|Invalid account data|Supply and account snapshots inconsistent|History unavailable)$/.test(e.message)?e.message:'Check address and try later.');}
}
