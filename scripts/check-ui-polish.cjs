const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-ui-polish-'));
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root, 'output/playwright/ui-polish');
fs.mkdirSync(output, { recursive: true });
const bootstrap = path.join(profile, 'bootstrap.cjs');
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(root+'/src/main.js')});`);
const failures = [];
async function check(name, callback) {
  try { await callback(); console.log('PASS:', name); }
  catch (error) { failures.push(`${name}: ${error.message}`); console.error('FAIL:', failures.at(-1)); }
}
async function fullyVisible(page, selector) {
  return page.locator(selector).evaluate(el => {
    const rect = el.getBoundingClientRect();
    const view = el.closest('.view').getBoundingClientRect();
    return rect.height > 0 && rect.top >= view.top && rect.bottom <= Math.min(innerHeight, view.bottom) && rect.left >= 0 && rect.right <= innerWidth;
  });
}
(async () => {
  const app = await _electron.launch({executablePath: require('electron'), args: [bootstrap]});
  const errors = [];
  try {
    const page = await app.firstWindow();
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    for (const [width, height] of [[1020,708], [1487,1058]]) {
      await app.evaluate(({BrowserWindow}, size) => BrowserWindow.getAllWindows().find(win=>win.getTitle()==='Lappy').setContentSize(...size), [width,height]);
      for (const theme of ['light','dark']) {
        await page.locator(`.theme-control [data-theme-choice="${theme}"]`).click();
        await page.locator('.nav-item[data-view="home"]').click();
        await check(`readable home labels ${theme}/${width}`, async () => {
          const fonts = await page.locator('.home-portrait span,#focus-start').evaluateAll(els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
          assert.ok(fonts.every(size=>size>=12), fonts.join(','));
        });
        await check(`selected text contrast ${theme}/${width}`, async () => {
          await page.waitForFunction(()=>document.getAnimations().every(animation=>animation.playState!=='running'));
          const colors=await page.locator('.theme-control [aria-pressed="true"]').evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor}));
          const luminance = color => color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
          const sorted=[luminance(colors.fg),luminance(colors.bg)].sort((a,b)=>a-b);
          assert.ok((sorted[1]+.05)/(sorted[0]+.05)>=4.5, JSON.stringify(colors));
        });
        await check(`home action visible ${theme}/${width}`, async()=>assert.ok(await fullyVisible(page,'#home-show-pet')));
        await page.screenshot({animations:'disabled',path:path.join(output,`home-${theme}-${width}.png`)});
        await page.locator('#home-detail').click();
        await check(`detail action visible ${theme}/${width}`,async()=>assert.ok(await fullyVisible(page,'#select-action')));
        await page.locator('.asset-row').first().click();
        await page.waitForFunction(()=>document.querySelector('#preview-video').readyState>=2);
        await check(`detail action visible after preview ${theme}/${width}`,async()=>assert.ok(await fullyVisible(page,'#select-action')));
        await page.screenshot({animations:'disabled',path:path.join(output,`detail-${theme}-${width}.png`)});
        await page.locator('.nav-item[data-view="reminders"]').click();
        await page.locator('#reminders-view').evaluate(el=>el.scrollTop=0);
        await check(`reminder submit visible ${theme}/${width}`,async()=>assert.ok(await fullyVisible(page,'#save-reminder')));
        await page.screenshot({animations:'disabled',path:path.join(output,`reminders-${theme}-${width}.png`)});
        await page.locator('.nav-item[data-view="settings"]').click();
        await page.screenshot({animations:'disabled',path:path.join(output,`settings-${theme}-${width}.png`)});
      }
    }
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(win=>win.getTitle()==='Lappy').setContentSize(1020,708));
    await page.locator('.nav-item[data-view="home"]').click();
    await page.locator('#focus-settings').click();
    await page.locator('#focus-page-start').click();
    await check('focus opens the current timer screen', async()=>{
      assert.equal(await page.locator('#focus-page-title').textContent(),'专注时间');
      assert.equal(await page.locator('#focus-page-status').textContent(),'专注中');
    });
    await check('focus progress reflects elapsed time', async()=>{
      await page.evaluate(()=>{focusTimer.deadline=Date.now()+focusTimer.duration*500;renderFocus();});
      assert.ok(Number(await page.locator('#focus-page-timeline').getAttribute('aria-valuenow'))>=49);
      assert.ok(Number(await page.locator('#focus-page-timeline').getAttribute('aria-valuenow'))<=51);
    });
    await page.locator('#focus-page-start').click();
    await check('focus pauses', async()=>assert.equal(await page.locator('#focus-page-status').textContent(),'已暂停'));
    await page.screenshot({animations:'disabled',path:path.join(output,'focus-dark-1020.png')});
    await check('focus return navigation',async()=>{
      await page.locator('#focus-back').click({timeout:1500});
      assert.ok(await page.locator('#home-view').isVisible());
    });
    await page.locator('.nav-item[data-view="reminders"]').click();
    await page.locator('#reminder-content').fill('');
    await page.locator('#save-reminder').click();
    await check('invalid reminder focuses visible field',async()=>{
      assert.equal(await page.locator('#reminder-content').getAttribute('aria-invalid'),'true');
      assert.ok(await fullyVisible(page,'#reminder-content'));
    });
    await page.locator('#reminder-content').fill('检查默认窗口长标题与提醒完成状态');
    await page.locator('#reminder-repeat-trigger').click();
 await page.getByRole('option',{name:'每天',exact:true}).click();
    await page.locator('#save-reminder').click();
    await page.locator('.completion-toggle').first().click();
    await check('reminder completion persists',async()=>{
      await page.reload();await page.waitForSelector('.home-portrait');
      await page.locator('.nav-item[data-view="reminders"]').click();
      assert.equal(await page.locator('#completed-count').textContent(),'01');
    });
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('.nav-item[data-view="settings"]').click();
    await check('reduced motion disables switch animation',async()=>{
      assert.equal(await page.locator('#settings-top').evaluate(el=>getComputedStyle(el,'::after').transitionDuration),'0s');
    });
    await page.keyboard.press('Tab');
    await check('keyboard focus has a visible outline', async()=>{
      assert.notEqual(await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle),'none');
    });
    assert.deepEqual(errors,[]);
    if(failures.length)throw new Error(failures.join('\n'));
    console.log('PASS: UI polish checks complete; screenshots:',output);
  } finally { await app.close(); }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
