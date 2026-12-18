const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const assert = require('node:assert/strict');
const profile = fs.mkdtempSync('/tmp/lappy-border-');
const bootstrap = path.join(profile, 'bootstrap.cjs');
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(profile+'/profile')});require(${JSON.stringify(root+'/src/main.js')});`);
(async()=>{
const app = await _electron.launch({executablePath:require(root+'/node_modules/electron'),args:[bootstrap]});
try {
const page = await app.firstWindow();
await page.waitForSelector('.home-portrait');
const out = path.join(root,'output/playwright/window-border');fs.mkdirSync(out,{recursive:true});
await page.emulateMedia({reducedMotion:'reduce'});
for (const theme of ['dark','light']) {
 await selectTheme(page, theme);
 for (const [width,height] of [[1020,708],[1200,760],[1487,1058]]) {
  await app.evaluate(({BrowserWindow}, size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),[width,height]);
  for (const zoom of [1,0.9]) {
   await app.evaluate(({BrowserWindow}, zoom)=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(zoom),zoom);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const geometry=await page.locator('.app-shell').evaluate(el=>({
    border:getComputedStyle(el).borderBottomWidth, radius:getComputedStyle(el).borderBottomLeftRadius,
    height:innerHeight, scrollHeight:document.documentElement.scrollHeight,
    width:innerWidth, scrollWidth:document.documentElement.scrollWidth
   }));
   assert.equal(geometry.border,'0px', 'The page must not draw a second window frame');
   assert.equal(geometry.radius,'0px');
   assert.ok(geometry.scrollHeight<=geometry.height+1,JSON.stringify(geometry));
   assert.ok(geometry.scrollWidth<=geometry.width+1,JSON.stringify(geometry));
   assert.ok(await page.locator('#home-show-pet').isVisible());
  }
  await page.screenshot({path:path.join(out,`${theme}-${width}.png`)});
 }
}
console.log('PASS: no inner window frame or decorative overflow at three window sizes, two zoom factors, and both themes.');
}finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
