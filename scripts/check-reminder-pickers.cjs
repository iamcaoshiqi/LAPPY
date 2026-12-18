const selectTheme = require('./select-theme.cjs');
const {_electron} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-reminder-pickers-'));
const output = path.join(root, 'output/playwright/reminder-pickers');
fs.mkdirSync(output, {recursive:true});
fs.writeFileSync(path.join(profile, 'boot.cjs'), `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(path.join(root,'src/main.js'))});`);
(async () => {
 let app;
 try {
  app = await _electron.launch({executablePath:require('electron'),args:[path.join(profile,'boot.cjs')],colorScheme:null});
  const page = await app.firstWindow();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.waitForSelector('.home-portrait');
  await page.locator('.nav-item[data-view="reminders"]').click();
  await page.locator('#reminder-time').fill('22:27');
  await page.locator('#reminder-time-trigger').click();
  await page.locator('#reminder-time-trigger').click();
  assert.equal(await page.locator(':popover-open').count(),0,'clicking an open trigger closes its picker');
  await page.locator('#reminder-time-trigger').click();
  const hours = page.getByRole('listbox',{name:'时',exact:true});
  const minutes = page.getByRole('listbox',{name:'分',exact:true});
  assert.equal(await minutes.evaluate(el=>getComputedStyle(el).scrollbarWidth),'none');
  const scrollBefore = await minutes.evaluate(el=>el.scrollTop);
  await minutes.hover();
  await page.mouse.wheel(0,80);
  await page.waitForFunction(before=>document.querySelector('[role="listbox"][aria-label="分"]').scrollTop>before,scrollBefore);
  assert.equal(await hours.locator('[aria-selected="true"]').textContent(),'22');
  await hours.getByRole('option',{name:'23',exact:true}).click();
  await minutes.getByRole('option',{name:'59',exact:true}).click();
  assert.equal(await page.locator('#reminder-time-menu').getByRole('button',{name:'完成'}).count(),0);
  assert.equal(await page.locator('#reminder-time').inputValue(),'23:59','time selection applies immediately');
  await page.locator('#reminders-view .page-heading h1').click();
  assert.equal(await page.locator(':popover-open').count(),0);
  assert.equal(await page.locator('#reminder-time').inputValue(),'23:59');
  await page.locator('#reminder-time').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#reminder-time').inputValue(),'00:59');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#reminder-time').inputValue(),'00:00');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#reminder-time-trigger').evaluate(el=>el===document.activeElement),true);

  await page.locator('#reminder-date').fill('2028-02-28');
  await page.locator('#reminder-date-trigger').click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#reminder-date').inputValue(),'2028-02-29','leap day can be selected with keyboard');
  await page.locator('#reminder-date-trigger').click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#reminder-date').inputValue(),'2028-03-01','keyboard crosses month boundary');
  await page.locator('#reminder-date').fill('2027-12-31');
  await page.locator('#reminder-date-trigger').click();
  await page.getByRole('button',{name:'下个月',exact:true}).click();
  await page.getByRole('button',{name:'2028年1月1日',exact:true}).click();
  assert.equal(await page.locator('#reminder-date').inputValue(),'2028-01-01');

  await page.locator('#reminder-repeat-trigger').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#reminder-repeat').inputValue(),'daily');
  assert.equal(await page.locator('#reminder-date-field').isVisible(),false);
  await page.locator('#reminder-content').fill('磨砂选单保存检查');
  await page.locator('#save-reminder').click();
  await page.waitForFunction(()=>document.querySelector('.reminder-item'));
  assert.equal((await page.evaluate(()=>window.desktopPet.getReminders([])))[0].time,'00:00');
  assert.equal(await page.locator('#reminder-repeat-trigger').textContent(),'单次','reset synchronizes trigger');
  await page.locator('.reminder-edit').click();
  assert.equal(await page.locator('#reminder-repeat-trigger').textContent(),'每天','editing synchronizes trigger');
  await page.locator('#reminder-repeat-trigger').click();
  await page.getByRole('option',{name:'单次',exact:true}).click();
  assert.equal(await page.locator('#reminder-date-field').isVisible(),true);
  await page.locator('#cancel-reminder-edit').click();
  await page.locator('#reminder-content').fill('非法时间');
  await page.locator('#reminder-time').fill('25:99');
  await page.locator('#save-reminder').click();
  assert.equal(await page.locator('#reminder-time').getAttribute('aria-invalid'),'true','text input still validates');
  await page.evaluate(()=>resetReminderForm());
  console.log('PASS: hours/minutes, keyboard, leap day, month/year navigation, daily/once, persistence, edit/reset, invalid input.');

  for (const [width,height] of [[1487,1018],[1020,708]]) {
   await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Lappy').setContentSize(...size),[width,height]);
   for (const theme of ['dark','light']) {
    await selectTheme(page, theme);
    for (const kind of ['time','date','repeat']) {
     await page.locator(`#reminder-${kind}-trigger`).click();
     const menu = page.locator(`#reminder-${kind}-menu`);
     const rect = await menu.boundingBox();
     assert.deepEqual(await page.locator('#reminder-form').evaluate(el=>[el.scrollLeft,el.scrollTop]),[0,0],'focusing popover options must not scroll the clipped form');
     assert.ok(rect.x>=0 && rect.y>=0 && rect.x+rect.width<=width && rect.y+rect.height<=height,`${kind}/${width}/${theme} stays on screen`);
     assert.match(await menu.evaluate(el=>getComputedStyle(el).backdropFilter),/blur/);
     await page.screenshot({path:path.join(output,`${kind}-${width}-${theme}.png`)});
     await page.keyboard.press('Escape');
    }
   }
  }
  await page.locator('#reminder-time-trigger').click();
  await page.locator('#reminder-repeat-trigger').click();
  assert.equal(await page.locator(':popover-open').count(),1,'only one picker stays open');
  await page.locator('#reminder-content').click();
  assert.equal(await page.locator(':popover-open').count(),0,'outside click closes');
  await page.locator('#reminder-date-trigger').click();
  await page.locator('.nav-item[data-view="home"]').click();
  assert.equal(await page.locator(':popover-open').count(),0,'navigation closes');
  assert.deepEqual(errors,[]);
  console.log('PASS: dark/light themes, standard/minimum windows, frosted surfaces, outside dismissal and navigation.');
 } finally { if(app) await app.close(); fs.rmSync(profile,{recursive:true,force:true}); }
})().catch(error=>{console.error(error);process.exitCode=1;});
