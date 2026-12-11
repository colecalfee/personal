const { chromium, devices } = require('playwright');
const fs=require('fs');const body=fs.readFileSync(__dirname+'/dist/index.html');
const CSP = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
(async()=>{const b=await chromium.launch();
for (const [n,o] of [['desk',{viewport:{width:1440,height:900}}],['iphone13',devices['iPhone 13']],['se',{viewport:{width:320,height:667},hasTouch:true,isMobile:true}]]){
 const c=await b.newContext({...o,reducedMotion:'reduce'});const p=await c.newPage();
 await p.route('**/*',r=>r.fulfill({status:200,headers:{'content-type':'text/html','content-security-policy':CSP},body}));
 await p.goto('https://h.test/');await p.keyboard.press('Enter');await p.waitForTimeout(300);
 const out=[];
 for (const id of ['spot-table','spot-bench']){ await p.focus('#'+id); await p.waitForTimeout(100);
  const r=await p.evaluate(i=>{const e=document.getElementById(i);const a=e.getBoundingClientRect(),s=e.querySelector('span').getBoundingClientRect();return [a.left,a.right,s.left,s.right,innerWidth].map(Math.round)},id);
  out.push(id+' frame '+r[0]+'..'+r[1]+' label '+r[2]+'..'+r[3]+' / '+r[4]+(r[0]>=0&&r[3]<=r[4]&&r[2]>=0&&r[1]<=r[4]?' OK':' CLIPPED'));
  await p.screenshot({path:__dirname+`/shots/${n}-focus-${id}.png`});}
 console.log(n,out.join(' | '));await c.close();}
await b.close();})();
