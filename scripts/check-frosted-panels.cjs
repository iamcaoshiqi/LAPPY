const selectTheme = require('./select-theme.cjs');
const {_electron} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-frosted-panels-'));
const output = path.join(root, 'output/playwright/frosted-panels');
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(profile,'boot.cjs'),`const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(path.join(root,'src/main.js'))});`);

(async()=>{
  let app;
  try {
    app=await _electron.launch({executablePath:require('electron'),args:[path.join(profile,'boot.cjs')],colorScheme:null});
    const page=await app.firstWindow();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    await page.evaluate(()=>document.fonts.ready);
    async function home(){await page.locator('.nav-item[data-view=home]').click();}
    for(const [width,height] of [[1020,708],[1280,820],[1487,1018]]) {
      await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),[width,height]);
      for(const theme of ['dark','light']) {
        await selectTheme(page, theme);
        for(const view of ['reminders','settings','home','operator','settings','home']) {
          await page.locator(`.nav-item[data-view=${view}]`).click();
          assert.equal(await page.locator('.nav-item[aria-current=page]').getAttribute('data-view'),view);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${width}/${theme}/${view}: no page overflow`);
        }
        await page.screenshot({path:path.join(output,`home-${width}-${theme}.png`)});
        await page.locator('#home-browse').click();
        await page.locator('#home-picker').waitFor({state:'visible'});
        await page.locator('#home-picker-close').click();
        await page.locator('#focus-settings').click();
        assert.ok(await page.locator('#focus-view').isVisible());
        await home();
      }
    }
    await page.locator('.nav-item[data-view=reminders]').click();
    await page.locator('#reminder-content').fill('磨砂卡片操作验收');
    await page.locator('#reminder-note').fill('确认背景层不会拦截表单操作。');
    await page.locator('#reminder-repeat-trigger').click();
 await page.getByRole('option',{name:'每天',exact:true}).click();
    await page.locator('#reminder-time').fill('10:30');
    await page.locator('#save-reminder').click();
    await page.locator('.reminder-copy>strong').getByText('磨砂卡片操作验收',{exact:true}).waitFor();
    assert.equal((await page.evaluate(()=>window.desktopPet.getReminders([])))[0].content,'磨砂卡片操作验收');
    await home();
    await page.locator('#focus-settings').focus();
    await page.keyboard.press('Enter');
    await page.locator('#focus-page-start').click();
    assert.equal(await page.locator('#focus-page-status').textContent(),'专注中');
    await page.locator('#focus-page-start').click();
    assert.equal(await page.locator('#focus-page-status').textContent(),'已暂停');
    await home();
    assert.deepEqual(errors,[]);
    console.log('PASS: three widths, light/dark navigation round trips, scroll bounds, picker, keyboard focus, reminder save and focus controls.');
  } finally {
    if(app) await app.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
