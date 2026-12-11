const { chromium, devices } = require('playwright');
const fs=require('fs');const body=fs.readFileSync(__dirname+'/dist/index.html');
(async()=>{const b=await chromium.launch();
for (const [n,o] of [['desktop',{viewport:{width:1280,height:800}}],['iphone13',devices['iPhone 13']]]){
 const size=n==='desktop'?{width:1280,height:800}:{width:390,height:844};
 const c=await b.newContext({...o,recordVideo:{dir:__dirname+'/recording/tmp-'+n,size}});const p=await c.newPage();
 await p.route('**/*',r=>r.fulfill({status:200,headers:{'content-type':'text/html'},body}));
 await p.goto('https://h.test/');await p.waitForTimeout(2000);
 await p.click('#enter');await p.waitForTimeout(6000);
 const r=await p.evaluate(()=>__arrival.state().rects);
 const tap=async(q)=>{const x=(Math.max(q[0],5)+Math.min(q[2],size.width-5))/2,y=(q[1]+q[3])/2; if(n==='desktop') await p.mouse.click(x,y); else await p.touchscreen.tap(x,y);};
 await tap(r.table);await p.waitForTimeout(5500);
 await p.click('#drawing [data-back]');await p.waitForTimeout(3000);
 const r2=await p.evaluate(()=>__arrival.state().rects);await tap(r2.bench);await p.waitForTimeout(5000);
 await p.click('#benchwork [data-back]');await p.waitForTimeout(2500);
 await p.click('#direct-link');await p.waitForTimeout(2000);
 const v=p.video();await c.close();fs.renameSync(await v.path(),__dirname+`/recording/hangar-v2-${n}.webm`);fs.rmSync(__dirname+'/recording/tmp-'+n,{recursive:true,force:true});}
await b.close();})();
