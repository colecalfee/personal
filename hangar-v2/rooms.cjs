const { chromium, devices } = require('playwright');
const fs=require('fs');const body=fs.readFileSync(__dirname+'/dist/index.html');
(async()=>{const b=await chromium.launch();
for (const [n,o] of [['desk',{viewport:{width:1440,height:900}}],['iphone13',devices['iPhone 13']]]){
 const c=await b.newContext({...o,reducedMotion:'reduce'});const p=await c.newPage();
 await p.route('**/*',r=>r.fulfill({status:200,headers:{'content-type':'text/html'},body}));
 await p.goto('https://h.test/');await p.click('#enter');await p.waitForTimeout(400);
 await p.screenshot({path:`/tmp/claude-0/s/824794523904/scratchpad/r-${n}.png`});console.log(n, JSON.stringify(await p.evaluate(()=>__arrival.state().rects)));await c.close();}
await b.close();})();
