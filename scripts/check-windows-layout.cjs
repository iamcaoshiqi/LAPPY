const selectTheme = require('./select-theme.cjs');
const {_electron} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {managerContentZoom} = require('../src/windows-window');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-windows-layout-'));
const output = path.join(root, 'output/windows-release/layout');
fs.mkdirSync(output, {recursive:true});
const bootstrap = path.join(profile, 'boot.cjs');
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(path.join(root,'src/main.js'))});`);

(async () => {
  const app = await _electron.launch({executablePath:require('electron'), args:[bootstrap]});
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    for (const [width,height] of [[1004,543],[784,556],[666,460]]) {
      const contentSize = await app.evaluate(({BrowserWindow}, {width,height}) => {
        const window = BrowserWindow.getAllWindows().find(win => win.getTitle() === 'Lappy');
        window.setMinimumSize(400,300);
        window.setContentSize(width,height);
        return window.getContentSize();
      }, {width,height});
      await app.evaluate(({BrowserWindow},zoom) => {
        BrowserWindow.getAllWindows().find(win => win.getTitle() === 'Lappy').webContents.setZoomFactor(zoom);
      }, managerContentZoom(...contentSize));
      for (const theme of ['light','dark']) {
        await selectTheme(page, theme);
        for (const [view,selector] of [['home','#home-show-pet'],['reminders','#save-reminder'],['settings','#about-open']]) {
          await page.locator(`.nav-item[data-view="${view}"]`).click();
          await page.locator(selector).scrollIntoViewIfNeeded();
          const visible = await page.locator(selector).evaluate(element => {
            const rect = element.getBoundingClientRect();
            return rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight + 1 && rect.right <= innerWidth + 1;
          });
          assert.ok(visible, `${view} action clipped at ${width}×${height}/${theme}`);
          await page.locator(selector).click({trial:true});
        }
        await page.locator('.nav-item[data-view="home"]').click();
        const aligned = await page.evaluate(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          return Math.abs(rect('.home-dock').bottom-rect('.home-focus-card').bottom)<=1 &&
            rect('.home-dock').bottom<=innerHeight+1 && rect('.home-dock').right<rect('.home-focus-card').left;
        });
        assert.ok(aligned, `Dock and timer fit at ${width}×${height}/${theme}`);
        await page.locator('#focus-settings').click();
        await page.locator('#focus-page-start').click();
        assert.equal(await page.locator('#focus-page-status').textContent(),'专注中');
        await page.locator('#focus-page-start').click();
        assert.equal(await page.locator('#focus-page-status').textContent(),'已暂停');
        const capture = await app.evaluate(async ({BrowserWindow}) => {
          const image = await BrowserWindow.getAllWindows().find(win => win.getTitle() === 'Lappy').capturePage();
          return image.toPNG().toString('base64');
        });
        fs.writeFileSync(path.join(output,`${width}-${height}-${theme}.png`),Buffer.from(capture,'base64'));
        await page.locator('#focus-back').click();
        await page.evaluate(() => {focusTimer.end();changeFocusLayout('end');renderFocus();});
      }
      console.log(`PASS: key actions accessible at ${width}×${height}, both themes`);
    }
    assert.deepEqual(errors,[]);
    console.log(`PASS: layout fitting on ${process.platform}; this does not replace native Windows acceptance.`);
  } finally { await app.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
