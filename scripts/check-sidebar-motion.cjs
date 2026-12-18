const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-sidebar-'));
const bootstrap = path.join(profile, 'bootstrap.cjs');
const output = path.join(root, 'output/playwright/sidebar-design');
fs.mkdirSync(output, {recursive:true});
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(path.join(root,'src/main.js'))});`);
const settled = page => page.waitForFunction(() => !document.querySelector('.app-shell').getAnimations().length && !document.querySelector('.sidebar').getAnimations({subtree:true}).length);
const geometry = page => page.evaluate(() => ({
  width:document.querySelector('.sidebar').getBoundingClientRect().width,
  icon:[...document.querySelectorAll('.nav-item img,.nav-item svg')].map(el=>({x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y,width:el.getBoundingClientRect().width})),
  opacity:Number(getComputedStyle(document.querySelector('.nav-item span')).opacity),
  scroll:document.documentElement.scrollWidth,
  viewport:innerWidth
}));
(async () => {
  let app;
  try {
    app = await _electron.launch({executablePath:require('electron'),args:[bootstrap]});
    const page = await app.firstWindow();
    const errors=[]; page.on('pageerror',error=>errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    await page.waitForSelector('body.sidebar-ready');
    const iconMotion=await page.evaluate(async()=>{
      document.body.dataset.input='pointer';
      const item=document.querySelector('.nav-item[data-view=operator]');
      item.click();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const icon=item.querySelector('svg,img');
      return icon.getAnimations({subtree:true}).some(animation=>animation.effect.getKeyframes().some(frame=>'transform' in frame));
    });
    assert.ok(iconMotion,'Changing navigation should animate the icon itself');
    await page.locator('.nav-item[data-view=home]').click();
    await page.waitForFunction(()=>!document.querySelector('.sidebar').getAnimations({subtree:true}).length);
    const results=[];
    for (const size of [[1020,740],[1201,901],[1440,960]]) {
      await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),size);
      for (const theme of ['light','dark']) {
        await selectTheme(page, theme);
        await settled(page);
        const before=await geometry(page);
        const labelsFit=await page.locator('.nav-item').evaluateAll(buttons=>buttons.every(button=>button.querySelector('span').getBoundingClientRect().right<=button.getBoundingClientRect().right-1));
        assert.ok(labelsFit,'Expanded navigation labels must not be clipped');
        // Start and sample inside the renderer to avoid transport delays.
        const during=await page.evaluate(async()=>{
          document.body.dataset.input='pointer';
          document.querySelector('#sidebar-toggle').click();
          await new Promise(resolve=>setTimeout(resolve,65));
          return {width:document.querySelector('.sidebar').getBoundingClientRect().width,opacity:Number(getComputedStyle(document.querySelector('.nav-item span')).opacity)};
        });
        assert.ok(during.width>76 && during.width<before.width,JSON.stringify({before,during}));
        assert.ok(during.opacity<1,'Label should fade during collapse');
        await settled(page);
        const collapsed=await geometry(page);
        assert.equal(collapsed.width,76);
        assert.deepEqual(collapsed.icon,before.icon,'Icons must stay on the same rail');
        assert.equal(collapsed.opacity,0);
        assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'),'false');
        assert.ok(collapsed.scroll<=collapsed.viewport);
        await page.locator('.nav-item[data-view=settings]').click();
        assert.ok(await page.locator('#settings-view').isVisible());
        await page.locator('#settings-sidebar').uncheck();
        await settled(page);
        assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'),'true');
        await page.locator('.nav-item[data-view=home]').click();
        await settled(page);
        assert.equal(await page.locator('.nav-item.active').evaluate(el=>getComputedStyle(el).borderWidth),'0px');
        if (size[0]===1020 && theme==='dark') await page.screenshot({path:path.join(output,'motion-current-1020.png')});
        if (size[0]===1440) await page.screenshot({path:path.join(output,`implemented-a-${theme}.png`)});
        results.push({size,theme,before:before.width,intermediate:during.width,collapsed:collapsed.width});
      }
    }
    // Reversal continues from the current layout, with no snap to an endpoint.
    const rapid=await page.evaluate(async()=>{
      const toggle=document.querySelector('#sidebar-toggle');
      const width=()=>document.querySelector('.sidebar').getBoundingClientRect().width;
      toggle.click(); await new Promise(resolve=>setTimeout(resolve,70));
      const before=width(); toggle.click(); const after=width();
      await new Promise(resolve=>setTimeout(resolve,40)); toggle.click();
      await new Promise(resolve=>setTimeout(resolve,35)); toggle.click();
      return {before,after};
    });
    assert.ok(Math.abs(rapid.before-rapid.after)<1,JSON.stringify(rapid));
    await settled(page);
    assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'),'true');
    for (const view of ['operator','reminders','settings','home']) {
      const moving=await page.evaluate(async view=>{
        const button=document.querySelector(`.nav-item[data-view=${view}]`);
        button.click();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        return button.querySelector('.nav-icon').getAnimations({subtree:true}).some(animation=>animation.effect.getKeyframes().some(frame=>'transform' in frame));
      },view);
      assert.ok(moving,`${view} icon should move on selection`);
      await settled(page);
      assert.equal(await page.locator('.nav-item[aria-current=page]').getAttribute('data-view'),view);
      const repeated=await page.evaluate(view=>{
        const button=document.querySelector(`.nav-item[data-view=${view}]`);
        button.click();
        return button.querySelector('.nav-icon').getAnimations({subtree:true}).length;
      },view);
      assert.equal(repeated,0,'Selecting the current view must not replay its icon transition');
    }
    const iconReversal=await page.evaluate(async()=>{
      const settings=document.querySelector('.nav-item[data-view=settings]');
      const knob=settings.querySelector('.nav-icon > .nav-slider-top');
      settings.click();
      await new Promise(resolve=>setTimeout(resolve,60));
      const before=getComputedStyle(knob).transform;
      document.querySelector('.nav-item[data-view=home]').click();
      return {before,after:getComputedStyle(knob).transform};
    });
    assert.equal(iconReversal.before,iconReversal.after,'An interrupted icon must reverse from its current pose');
    await settled(page);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('.nav-item[data-view=settings]').click();
    assert.equal(await page.locator('.nav-icon').evaluateAll(icons=>icons.flatMap(icon=>icon.getAnimations({subtree:true})).length),0);
    await page.locator('.nav-item[data-view=home]').click();
    await page.locator('#sidebar-toggle').click();
    assert.equal((await geometry(page)).width,76);
    assert.equal(await page.locator('.app-shell').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    await page.reload(); await page.waitForSelector('body.sidebar-ready');
    assert.equal((await geometry(page)).width,76,'Saved collapse state must restore without entry motion');
    await page.locator('#sidebar-toggle').click();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('#sidebar-toggle').focus();
    await page.keyboard.press('Enter');
    assert.equal((await geometry(page)).width,76,'Keyboard toggle remains immediate');
    await page.keyboard.press('Enter');
    await page.locator('.nav-item[data-view=reminders]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.nav-icon').evaluateAll(icons=>icons.flatMap(icon=>icon.getAnimations({subtree:true})).length),0,'Keyboard navigation stays immediate');
    await page.locator('.nav-item[data-view=home]').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({passed:true,results,rapid,iconReversal,errors},null,2));
    fs.writeFileSync(path.join(output,'motion-check.json'),JSON.stringify({passed:true,results,rapid,iconReversal,errors},null,2));
    if (process.argv.includes('--render-studies')) {
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.addScriptTag({path:path.join(root,'docs/previews/sidebar-2026-12-03/designs.js')});
      for (const variant of ['a','b','c']) {
        await page.evaluate(variant=>SidebarStudies.apply(variant),variant);
        for (const theme of ['dark','light']) {
          await selectTheme(page, theme);
          await page.evaluate(()=>document.fonts.ready);
          await page.screenshot({path:path.join(output,`${variant}-${theme}.png`)});
          await page.locator('.sidebar').screenshot({path:path.join(output,`${variant}-${theme}-sidebar.png`)});
          const border=await page.locator('.nav-item.active').evaluate(el=>getComputedStyle(el).borderWidth);
          assert.equal(border,'0px');
          await page.locator('#sidebar-toggle').click();
          await page.locator('.sidebar').screenshot({path:path.join(output,`${variant}-${theme}-collapsed.png`)});
          await page.locator('#sidebar-toggle').click();
        }
        await selectTheme(page, 'dark');
        await page.locator('#sidebar-toggle').click();
        assert.equal((await geometry(page)).width,76);
        await page.locator('.sidebar').screenshot({path:path.join(output,`${variant}-collapsed.png`)});
        await page.locator('#sidebar-toggle').click();
      }
      await page.evaluate(()=>SidebarStudies.apply('a'));
      await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1020,740));
      await page.screenshot({path:path.join(output,'a-dark-1020.png')});
      const boardReady=app.waitForEvent('window');
      await app.evaluate(({BrowserWindow},file)=>{
        const board=new BrowserWindow({width:1240,height:1024,useContentSize:true,webPreferences:{contextIsolation:true,nodeIntegration:false}});
        board.loadFile(file);
      },path.join(root,'docs/previews/sidebar-2026-12-03/index.html'));
      const board=await boardReady;
      await board.waitForLoadState('load');
      await board.evaluate(()=>Promise.all([...document.images].map(image=>image.decode())));
      await board.screenshot({path:path.join(output,'sidebar-comparison.png'),fullPage:true});
      await board.evaluate(()=>window.close());
    }
  } finally {
    if (app) await app.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
