const selectTheme = require('./select-theme.cjs');
const {_electron} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-reminder-ui-'));
const output = path.join(root, 'output/playwright/reminder-ui');
const now = new Date(2026,11,3,12);
const seed = [
  {id:'reward',content:'领取每日任务奖励',note:'把今天的奖励收好，再继续冒险。',daily:true,time:'21:30'},
  {id:'files',content:'整理本周的素材文件',note:'检查透明背景，归档到对应干员目录。',date:'2026-12-03',time:'22:00'},
  {id:'read',content:'睡前阅读',date:'2026-12-03',time:'22:30'}
];
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(profile,'boot.cjs'),`const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});const NativeDate=Date;global.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[${now.getTime()}]));}static now(){return ${now.getTime()};}};require(${JSON.stringify(path.join(root,'src/main.js'))});`);

(async()=>{
 let app;
 try {
  app=await _electron.launch({executablePath:require('electron'),args:[path.join(profile,'boot.cjs')],timeout:30000});
  const page=await app.firstWindow({timeout:20000});
  page.setDefaultTimeout(10000);
  const errors=[];
  let narrowOverlap=false;
  page.on('pageerror',error=>errors.push(error.message));
  async function shot(name){
   await page.evaluate(()=>Promise.all(document.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{}))));
   await page.screenshot({path:path.join(output,name)});
  }
  await page.waitForSelector('.home-portrait');
  assert.equal(await page.locator('body').getAttribute('data-view'),'home','initial home screen has an active view identity');
  await page.clock.setFixedTime(now);
  async function load(items=seed){
   await page.evaluate(async items=>{await window.desktopPet.saveReminders(items);},items);
   await page.locator('.nav-item[data-view="reminders"]').click();
   await page.locator('.nav-item[data-view="home"]').click();
  }
  const home=page.locator('#home-reminders');
  const button=id=>home.locator(`[data-reminder-id="${id}"] .today-toggle`);
  const saved=()=>page.evaluate(()=>window.desktopPet.getReminders([]));
  async function waitSaved(id,done){await page.waitForFunction(async({id,done})=>{let item=(await window.desktopPet.getReminders([])).find(item=>item.id===id);return Boolean(item?.completedOn)===done;},{id,done});}
  const toggle=page.locator('#home-reminder-toggle');
  const add=page.locator('#home-add-reminder');
  await load([]);
  assert.equal(await add.count(),1);
  assert.equal(await toggle.textContent(),'今日暂无提醒');
  await toggle.hover();
  assert.equal(await toggle.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  await add.click();
  await page.locator('#reminder-content').fill('首页新增');
  await page.locator('#save-reminder').click();
  await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
  assert.equal((await saved())[0].content,'首页新增');
  assert.ok(await add.evaluate(el=>el===document.activeElement));
  await load([{...seed[0],content:'长标题'.repeat(35)},...seed.slice(1),{...seed[1],id:'four',time:'23:59'}]);
  assert.equal(await home.locator('.today-toggle').count(),3);
  const art=page.locator('.home-art img');
  const before=await art.boundingBox();
  await toggle.click();
  await load();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert.match(await toggle.textContent(),/还剩 3 项/);
  assert.ok(await toggle.evaluate(el=>el.querySelector('svg') && el.parentElement.scrollWidth<=el.parentElement.clientWidth));
  assert.deepEqual(await art.boundingBox(),before);
  await add.click();
  await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  await toggle.click();
  await page.locator('.nav-item[data-view="reminders"]').click();
  await page.locator('#reminder-content').fill('未保存');
  await page.locator('.nav-item[data-view="home"]').click();
  await add.click();
  assert.equal(await page.locator('body').getAttribute('data-view'),'reminders');
  assert.equal(await page.locator('#reminder-content').inputValue(),'未保存');
  await page.evaluate(()=>resetReminderForm());
  await load();
  assert.equal(await home.locator('.today-toggle').count(),3,'all today items have accessible completion controls');
  await button('reward').click();
  await waitSaved('reward',true);
  assert.equal(await button('reward').getAttribute('aria-pressed'),'true');
  assert.equal(await home.locator('.today-row').count(),3,'completed rows remain until all tasks finish');
  await button('reward').click();
  await waitSaved('reward',false);
  assert.equal(await button('reward').getAttribute('aria-pressed'),'false','completion can be restored');
  await button('reward').evaluate(el=>{el.click();el.click();});
  await waitSaved('reward',true);
  assert.equal(await button('reward').getAttribute('aria-pressed'),'true','duplicate click while saving is ignored');
  await button('files').click();
  await waitSaved('files',true);
  assert.equal(await home.locator('.today-row').count(),3,'two completed items do not finish a three-item day');
  await selectTheme(page, 'dark');
  await shot('home-checklist-dark.png');
  await button('read').click();
  await home.locator('.today-row.is-falling').first().waitFor({state:'attached'});
  await page.screenshot({path:path.join(output,'home-falling-dark.png')});
  await page.getByRole('button',{name:'今日提醒已全部完成',exact:true}).waitFor();
  assert.ok((await saved()).every(item=>item.completedOn==='2026-12-03'),'falling preserves saved completion records');
  await shot('home-complete-dark.png');
  await page.reload();
  await page.waitForSelector('.home-portrait');
  await page.clock.setFixedTime(now);
  await page.getByRole('button',{name:'今日提醒已全部完成',exact:true}).waitFor();
  assert.equal(await home.locator('.is-falling').count(),0,'reload does not replay celebration');
  await load([seed[0]]);
  await button('reward').click();
  await home.locator('.is-falling').waitFor({state:'attached'});
  await page.locator('.nav-item[data-view="reminders"]').evaluate(el=>el.click());
  await page.locator('.nav-item[data-view="home"]').click();
  await page.getByRole('button',{name:'今日提醒已全部完成',exact:true}).waitFor();
  assert.equal(await home.locator('.is-falling').count(),0,'navigation cancels rather than replaying the fall');
  console.log('PASS: complete, restore, rapid clicks, all three tasks, falling and persistence.');

  await load([{...seed[0],completedOn:'2026-12-03'}]);
  await page.clock.setFixedTime(new Date(2026,11,4,0,1));
  await page.evaluate(()=>{renderReminders();renderWorkbenchReminders();});
  assert.equal(await button('reward').getAttribute('aria-pressed'),'false','daily reminders reset after midnight');
  await page.clock.setFixedTime(now);
  await load([seed[0],{id:'hidden',content:'被隐藏的到期提醒',date:'2026-12-03',time:'08:00'}]);
  await page.evaluate(()=>{hideExpiredToggle.checked=true;renderWorkbenchReminders();});
  await button('reward').click();
  await waitSaved('reward',true);
  assert.equal(await page.getByRole('button',{name:'今日提醒已全部完成',exact:true}).count(),0,'hidden pending items block all-complete');
  await page.evaluate(()=>{hideExpiredToggle.checked=false;renderWorkbenchReminders();});
  assert.equal(await button('hidden').count(),1);

  await load([seed[0]]);
  await page.emulateMedia({reducedMotion:'reduce'});
  await button('reward').click();
  await page.getByRole('button',{name:'今日提醒已全部完成',exact:true}).waitFor();
  assert.equal(await home.locator('.is-falling').count(),0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await load([seed[0]]);
  await button('reward').press('Space');
  await page.getByRole('button',{name:'今日提醒已全部完成',exact:true}).waitFor();
  assert.equal(await home.locator('.is-falling').count(),0);
  assert.equal(await toggle.evaluate(el=>el===document.activeElement),true,'keyboard focus survives all-complete');
  console.log('PASS: midnight, hidden items, reduced motion and keyboard focus.');

  await load([seed[0]]);
  const blocker=path.join(profile,'profile','reminders.json.tmp');
  fs.mkdirSync(blocker);
  await button('reward').click();
  await page.getByText('提醒保存失败，请重试。',{exact:true}).waitFor();
  const feedback=page.locator('#workbench-feedback');
  const failureStyle=await feedback.evaluate(el=>{const style=getComputedStyle(el);return {height:el.getBoundingClientRect().height,border:style.borderTopWidth,blur:style.backdropFilter,align:style.textAlign};});
  assert.deepEqual(failureStyle,{height:44,border:'0px',blur:'blur(20px) saturate(1.15)',align:'center'},'save failures use the same compact glass feedback as deletion');
  await shot('save-failed-toast-dark.png');
  assert.equal(await button('reward').getAttribute('aria-pressed'),'false','save failure rolls back checked state');
  assert.equal((await saved())[0].completedOn,undefined);
  assert.equal(await page.evaluate(()=>ReminderModel.todaySummary(reminders).pendingCount),1);
  fs.rmdirSync(blocker);
  await feedback.waitFor({state:'hidden',timeout:2500});

  await page.locator('.nav-item[data-view="reminders"]').click();
  const row=page.locator('.reminder-item').first();
  const order=await row.evaluate(el=>{const title=el.querySelector('.reminder-copy>strong').getBoundingClientRect(),note=el.querySelector('.reminder-copy>small').getBoundingClientRect(),time=el.querySelector('.reminder-schedule').getBoundingClientRect();return title.top<note.top&&note.top<time.top;});
  assert.ok(order,'title, detail, then time');
  await row.getByRole('button',{name:'删除 领取每日任务奖励',exact:true}).click();
  const dialog=page.locator('#delete-reminder-dialog');
  await dialog.evaluate(el=>Promise.all(el.getAnimations().map(animation=>animation.finished)));
  assert.equal(await dialog.locator('button[value="cancel"]').evaluate(el=>document.activeElement===el),true);
  assert.deepEqual(await dialog.locator('button').allTextContents(),['取消','删除']);
  assert.equal(await dialog.evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  assert.equal(await dialog.evaluate(el=>el.getBoundingClientRect().width),520);
  await shot('delete-dialog-dark.png');
  await dialog.locator('button[value="cancel"]').click();
  assert.equal((await saved()).length,1);
  await row.getByRole('button',{name:'删除 领取每日任务奖励',exact:true}).click();
  fs.mkdirSync(blocker);
  await dialog.locator('button[value="delete"]').click();
  await page.getByText('提醒保存失败，请重试。',{exact:true}).waitFor();
  assert.equal(await dialog.isVisible(),true,'failed delete remains reviewable');
  assert.equal((await saved()).length,1);
  fs.rmdirSync(blocker);
  await dialog.locator('button[value="delete"]').click();
  await dialog.waitFor({state:'hidden'});
  const toast=page.locator('#workbench-feedback');
  assert.equal(await toast.textContent(),'提醒已删除');
  assert.equal(await toast.evaluate(el=>el.getBoundingClientRect().height),44);
  await shot('deleted-toast-dark.png');
  await toast.waitFor({state:'hidden',timeout:3000});
  assert.equal((await saved()).length,0);
  console.log('PASS: failed saves, delete/cancel/failure, fixed glass dialog and two-second toast.');

  await load([...seed,{id:'long',content:'这是一条需要换行显示且不能挤压完成选框与编辑删除操作的长标题'.repeat(3),note:'较长详情也应该保留正常阅读空间。'.repeat(10),date:'2026-12-03',time:'23:59'}]);
  for(const [width,height] of [[1487,1018],[1020,708],[800,708]]){
   // The shipped window minimum is 1020px. Relax it only in this test to exercise the narrow CSS layout.
   await app.evaluate(({BrowserWindow},size)=>{const window=BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Lappy');window.setMinimumSize(760,640);window.setContentSize(...size);},[width,height]);
   assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight]),[width,height],'requested test viewport is actually applied');
   for(const theme of ['dark','light']){
    await selectTheme(page, theme);
    await page.locator('.nav-item[data-view="reminders"]').click();
    assert.equal(await page.locator('.reminder-item').evaluateAll(rows=>rows.every(el=>el.scrollWidth<=el.clientWidth+1)),true,`${width}/${theme}: list does not overflow`);
    await shot(`list-${width}-${theme}.png`);
    await page.locator('.nav-item[data-view="home"]').click();
    assert.equal(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,`${width}/${theme}: home does not overflow`);
    assert.equal(await home.locator('.today-row').count(),3);
    assert.ok(await page.locator('#home-all-reminders').isVisible());
    if(width===800) narrowOverlap ||= await page.evaluate(()=>document.querySelector('.today-panel').getBoundingClientRect().bottom>document.querySelector('.home-bottom').getBoundingClientRect().top);
    await shot(`home-${width}-${theme}.png`);
   }
  }
  await load([seed[0]]);
  // Delay only the IPC boundary; keep the real service and real disk commits.
  await app.evaluate(async ({app,ipcMain,BrowserWindow},servicePath)=>{
   const taskRequire=process.getBuiltinModule('module').createRequire(servicePath);
   const {createReminderService}=taskRequire(servicePath);
   const {join}=taskRequire('node:path');
   const service=createReminderService({filePath:join(app.getPath('userData'),'reminders.json'),notify:async()=>{},onChange:items=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Lappy').webContents.send('reminders:changed',items)});
   ipcMain.removeHandler('reminders:save');
   ipcMain.removeHandler('reminders:get');
   ipcMain.handle('reminders:get',()=>service.getAll());
   ipcMain.handle('reminders:save',async(_event,items)=>{
    await new Promise(resolve=>setTimeout(resolve,1500));
    const result=service.update(items);
    if(global.__removeCompletedDuringSave) service.update(result.filter(item=>!item.completedOn));
    return result;
   });
  },path.join(root,'src/reminder-service.js'));
  await page.evaluate(()=>{
   window.__observedFall=false;
   window.__visibilityChanges=[];
   document.addEventListener('visibilitychange',()=>window.__visibilityChanges.push(document.hidden));
   new MutationObserver(()=>{if(document.querySelector('.is-falling'))window.__observedFall=true;}).observe(document.querySelector('#home-reminders'),{subtree:true,attributes:true,attributeFilter:['class']});
  });
  await button('reward').click();
  // Electron under the debugger does not report native hide/show visibility here.
  // Exercise the renderer's visibility boundary while the real disk save is pending.
  await page.evaluate(()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));
   Object.defineProperty(document,'hidden',{configurable:true,value:false});
   document.dispatchEvent(new Event('visibilitychange'));
   delete document.hidden;
  });
  await page.getByRole('button',{name:'今日提醒已全部完成',exact:true}).waitFor();
  const replayed=await page.evaluate(()=>window.__observedFall);
  assert.deepEqual(await page.evaluate(()=>window.__visibilityChanges),[true,false],'test dispatches hidden and visible states while saving');
  await load([seed[0]]);
  await app.evaluate(()=>{global.__removeCompletedDuringSave=true;});
  await button('reward').click();
  await page.getByText('今日暂无提醒',{exact:true}).waitFor();
  assert.equal((await saved()).length,0,'newer authoritative snapshot can remove the clicked item');
  assert.deepEqual({replayed,errors,narrowOverlap},{replayed:false,errors:[],narrowOverlap:false},'pending save lifecycle and narrow layout remain safe');
  console.log('PASS: hide/show during pending save and authoritative removal race.');
  console.log('PASS: three widths, both themes, long content; no renderer errors.');
 } finally {
  if(app) await app.close();
  fs.rmSync(profile,{recursive:true,force:true});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
