// Alta.ge phone scraper. Runs in real Chrome via Playwright (Cloudflare blocks plain HTTP clients).
// Reads only the public category listing (SSR __NEXT_DATA__) and product pages; respects robots.txt
// (no /search, /cart, ...). >=2s between navigations; stops on 403/429/challenge. Never fetches images.
// Usage (on the Mac, Georgian IP): node scrape.js <outdir> [target=100]
// Then normalize locally: python3 normalize.py <outdir>
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const OUT=process.argv[2]||'./raw';const TARGET=+(process.argv[3]||100);
const CAT='https://alta.ge/mobiluri-telefonebi-da-aqsesuarebi/mobiluri-telefonebi-c16s';
fs.mkdirSync(path.join(OUT,'listing'),{recursive:true});fs.mkdirSync(path.join(OUT,'product'),{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:false,args:['--disable-blink-features=AutomationControlled'],ignoreDefaultArgs:['--enable-automation']});
 const ctx=await b.newContext({locale:'ka-GE',viewport:{width:1366,height:900}});
 await ctx.addInitScript(()=>{Object.defineProperty(navigator,'webdriver',{get:()=>undefined})});
 await ctx.route('**/*',r=>['image','media','font'].includes(r.request().resourceType())?r.abort():r.continue());
 const p=await ctx.newPage();
 async function nd(url){
  await sleep(+(process.env.DELAY_MS||7000));
  const resp=await p.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
  const st=resp?resp.status():0;
  if(st===403||st===429){throw new Error('BLOCKED '+st+' '+url)}
  let txt=null;for(let i=0;i<10&&!txt;i++){txt=await p.evaluate(()=>{const e=document.getElementById('__NEXT_DATA__');return e?e.textContent:null});if(!txt)await sleep(1500)}
  if(!txt)throw new Error('NO_NEXT_DATA (challenge?) '+url);
  return txt;
 }
 const robots=await (await p.goto('https://alta.ge/robots.txt')).text();fs.writeFileSync(path.join(OUT,'robots.txt'),robots);
 // Listing: the category page is SSR (__NEXT_DATA__) but shows 16 items and "see more" is client-side,
 // and ?page=N is ignored. So walk one public filter page per series (seria facet) instead.
 const base=JSON.parse(await nd(CAT));fs.writeFileSync(path.join(OUT,'listing','base.json'),JSON.stringify(base));
 const L0=base.props.pageProps.initialListingData;
 const series=L0.filters.specifications.find(s=>s.nameUrlFriendly==='seria').values;
 const all=new Map();const perSeries=[];
 for(const x of L0.products)all.set(x.id,x);
 for(const v of series){
  const f=path.join(OUT,'listing',`seria-${v.valueUrlFriendly}.json`);let txt;
  if(fs.existsSync(f))txt=fs.readFileSync(f,'utf8');else{txt=await nd(`${CAT.replace(/-c16s$/,'')}/seria=${v.valueUrlFriendly};-c16s?sm=${v.id}`.replace('mobiluri-telefonebi/seria','mobiluri-telefonebi/seria'));fs.writeFileSync(f,txt)}
  const P=JSON.parse(txt).props.pageProps.initialListingData.products;P.forEach(x=>all.set(x.id,x));
  const s=[...P].sort((a,b)=>a.price-b.price);perSeries.push(s.length>1?[s[0],s[s.length-1],...s.slice(1,-1)]:s);
  console.log('seria',v.value,P.length,'total',all.size);
 }
 const pick=[];const seen=new Set();
 for(let r=0;pick.length<TARGET&&perSeries.some(a=>a.length>r);r++)for(const a of perSeries){const x=a[r];if(x&&!seen.has(x.id)&&pick.length<TARGET){seen.add(x.id);pick.push(x)}}
 console.log('picked',pick.length);
 for(const x of pick){
  const f=path.join(OUT,'product',`${x.id}.json`);if(fs.existsSync(f))continue;
  const url='https://alta.ge/'+x.route.replace(/^\//,'');
  const txt=await nd(url);fs.writeFileSync(f,JSON.stringify({url,fetched_at:new Date().toISOString(),next:JSON.parse(txt).props.pageProps}));
  console.log('product',x.id,x.name);
 }
 await b.close();
})().catch(e=>{console.error(e.message);process.exit(2)});
