const selectTheme = require('./select-theme.cjs');
const {_electron} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-sidebar-theme-'));
const output = path.join(root, 'output/playwright/sidebar-theme');
fs.mkdirSync(path.join(profile, 'profile'), {recursive:true});
fs.mkdirSync(output, {recursive:true});
fs.writeFileSync(path.join(profile, 'profile', 'appearance.json'), JSON.stringify({appearance:'dark',petAlwaysOnTop:true}));
fs.writeFileSync(path.join(profile, 'boot.cjs'), `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(path.join(root,'src/main.js'))});`);

(async()=>{
  let app;
  try {
    app=await _electron.launch({executablePath:require('electron'),args:[path.join(profile,'boot.cjs')],colorScheme:null});
    const page=await app.firstWindow();
    const session=await page.context().newCDPSession(page);
    await page.waitForSelector('body.sidebar-ready');
    await page.waitForSelector('.home-portrait');
    await page.evaluate(()=>document.fonts.ready);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const settled=()=>page.waitForFunction(()=>!document.querySelector('.app-shell').getAnimations().length&&!document.querySelector('.sidebar').getAnimations({subtree:true}).length);
    async function capture(name) {
      await settled();
      const box=await page.locator('.sidebar').boundingBox();
      const {data}=await session.send('Page.captureScreenshot',{format:'png',fromSurface:false});
      const shot=await app.evaluate(({nativeImage},{data,box})=>nativeImage.createFromBuffer(Buffer.from(data,'base64')).crop({x:Math.floor(box.x),y:Math.floor(box.y),width:Math.ceil(box.width),height:Math.ceil(box.height)}).toPNG().toString('base64'),{data,box});
      const buffer=Buffer.from(shot,'base64');fs.writeFileSync(path.join(output,`${name}.png`),buffer);return buffer;
    }
    const results=[];
    for (const size of [[1227,748]]) {
      await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),size);
      for (const collapsed of [false,true]) {
        await page.evaluate(collapsed=>applySidebar(collapsed),collapsed);
        const name=`${size[0]}-${collapsed?'collapsed':'expanded'}`;
        const baseline=await capture(`${name}-initial-dark`);
        for (let pass=0;pass<3;pass++) {
          await selectTheme(page, 'light');
          await page.waitForFunction(()=>document.documentElement.dataset.appearance==='light');
          await capture(`${name}-light-${pass}`);
          await selectTheme(page, 'dark');
          await page.waitForFunction(()=>document.documentElement.dataset.appearance==='dark');
          const after=await capture(`${name}-returned-dark-${pass}`);
          const difference=await app.evaluate(({nativeImage},[a,b])=>{
            const first=nativeImage.createFromBuffer(Buffer.from(a,'base64'));
            const second=nativeImage.createFromBuffer(Buffer.from(b,'base64'));
            const left=first.toBitmap(),right=second.toBitmap(),{width,height}=first.getSize();
            let changed=0,maxDelta=0;
            const columns=Array(width).fill(0);
            for(let offset=0;offset<left.length;offset+=4){
              const delta=Math.max(...[0,1,2].map(channel=>Math.abs(left[offset+channel]-right[offset+channel])));
              maxDelta=Math.max(maxDelta,delta);
              if(delta>1){changed++;columns[(offset/4)%width]++;}
            }
            return {width,height,changed,maxDelta,columns:columns.map((count,x)=>({x,count})).filter(item=>item.count>height/2)};
          },[baseline.toString('base64'),after.toString('base64')]);
          results.push({name,pass,...difference});
        }
      }
    }
    fs.writeFileSync(path.join(output,'theme-check.json'),JSON.stringify({results,errors},null,2));
    console.log(JSON.stringify({results,errors},null,2));
    assert.ok(results.every(result=>result.columns.length===0),'Returning to dark mode must not leave a persistent vertical color band');
    assert.deepEqual(errors,[]);
  } finally {
    if(app) await app.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
