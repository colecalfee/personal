const { chromium, devices } = require('playwright');
const fs=require('fs');const body=fs.readFileSync(__dirname+'/dist/index.html');
const CSP = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
(async()=>{const b=await chromium.launch();
for (const [n,o,target] of [['desktop',{viewport:{width:1280,height:800}},'table'],['iphone13',devices['iPhone 13'],'bench']]){
 const size=n==='desktop'?{width:1280,height:800}:{width:390,height:844};
 const dir=__dirname+'/shots/tmp-'+n;
 const c=await b.newContext({...o,recordVideo:{dir,size}});const p=await c.newPage();
 await p.route('**/*',r=>r.fulfill({status:200,headers:{'content-type':'text/html','content-security-policy':CSP},body}));
 await p.goto('https://h.test/');await p.waitForTimeout(2000);
 if(n==='desktop') await p.click('#enter'); else await p.tap('#enter');
 await p.waitForTimeout(6000);
 const q=(await p.evaluate(()=>__arrival.state().rects))[target];
 const x=(q[0]+q[2])/2,y=(q[1]+q[3])/2; if(n==='desktop') await p.mouse.click(x,y); else await p.touchscreen.tap(x,y);
 await p.waitForTimeout(5000);
 const v=p.video();await c.close();fs.renameSync(await v.path(),__dirname+`/shots/hangar-v2-${n}-${n==='desktop'?'arrival-to-drawing':'arrival-to-bench'}.webm`);fs.rmSync(dir,{recursive:true,force:true});}
await b.close();})();
