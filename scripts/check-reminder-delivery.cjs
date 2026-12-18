const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-delivery-'));
const output = path.join(root, 'output/playwright/reminder-delivery');
const initialTime = new Date(2026, 11, 2, 12, 0, 55).getTime();
fs.mkdirSync(output, {recursive:true});
fs.writeFileSync(path.join(profile, 'boot.cjs'), `
const {app}=require('electron');
require('os').homedir=()=>${JSON.stringify(profile)};
app.setPath('userData',${JSON.stringify(path.join(profile, 'profile'))});
const NativeDate=Date;
global.__reminderTestNow=${initialTime};
global.Date=class extends NativeDate {
  constructor(...args){super(...(args.length?args:[global.__reminderTestNow]));}
  static now(){return global.__reminderTestNow;}
};
require(${JSON.stringify(path.join(root,'src/main.js'))});
`);

(async () => {
  let app;
  try {
    console.log('Launching isolated reminder delivery check…');
    app = await _electron.launch({executablePath:require('electron'),args:[path.join(profile,'boot.cjs')],timeout:30000});
    const errors = [];
    app.on('window',window => window.on('pageerror',error => errors.push(error.message)));
    const page = await app.firstWindow({timeout:20000});
    page.on('pageerror',error => errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.waitForSelector('.home-portrait');
    await page.clock.setFixedTime(new Date(initialTime));
    await page.locator('.nav-item[data-view="reminders"]').click();
    async function addReminder(content, time) {
      await page.locator('#reminder-content').fill(content);
      await page.locator('#reminder-date').fill('2026-12-02');
      await page.locator('#reminder-time').fill(time);
      await page.locator('#save-reminder').click();
      assert.ok((await page.locator('#reminder-list').textContent()).includes(content));
    }
    await addReminder('主面板打开时的到点提醒', '12:01');
    await addReminder('主面板关闭后的到点提醒', '12:02');
    async function advanceUntilVisible(due, content, label) {
      const started = performance.now();
      await app.evaluate((_electron, now) => { global.__reminderTestNow = now; }, due);
      do {
        const visible = await app.evaluate(async ({BrowserWindow}, content) => {
          const win = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Lappy Reminder');
          if (!win?.isVisible()) return false;
          return await win.webContents.executeJavaScript("document.querySelector('#bubble-content')?.textContent") === content;
        }, content);
        if (visible) {
          console.log(`PASS: ${label} visible ${Math.round(performance.now() - started)} ms after due, including the scheduler tick.`);
          return;
        }
        await new Promise(resolve => setTimeout(resolve,25));
      } while (performance.now() - started < 3000);
      assert.fail(`${label} did not appear within 3 seconds`);
    }
    const firstDue = new Date(2026,11,2,12,1).getTime();
    await advanceUntilVisible(firstDue, '主面板打开时的到点提醒', 'Cold pet and first bubble');
    await page.clock.setFixedTime(new Date(firstDue));
    const bubble = app.windows().find(p => p.url().endsWith('/pet/reminder.html'));
    const pet = app.windows().find(p => p.url().includes('/pet/pet.html'));
    await pet.waitForFunction(() => document.querySelector('#pet-video')?.readyState >= 2);
    bubble.setDefaultTimeout(5000);
    assert.equal(await bubble.locator('#bubble-date').textContent(),'2026/12/02');
    assert.equal(await bubble.locator('#bubble-clock').textContent(),'12:01');
    assert.equal((await bubble.locator('#bubble-time').textContent()).includes('·'),false);
    assert.equal(await bubble.locator('#bubble-time').evaluate(el=>getComputedStyle(el).columnGap),'12px');
    assert.match(await bubble.locator('#reminder-bubble').evaluate(el=>getComputedStyle(el).backdropFilter),/blur/);
    await bubble.screenshot({path:path.join(output,'foreground-bubble.png')});
    for (const theme of ['dark','light']) {
      await selectTheme(page, theme);
      await bubble.waitForFunction(theme=>document.documentElement.dataset.appearance===theme,theme);
      await bubble.screenshot({path:path.join(output,`bubble-${theme}.png`)});
      if (process.env.CAPTURE_NATIVE === '1') {
        const {execFileSync}=require('node:child_process');
        const bounds=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Lappy Reminder').getBounds());
        execFileSync('/usr/sbin/screencapture',['-x',`-R${bounds.x},${bounds.y},${bounds.width},${bounds.height}`,path.join(output,`bubble-native-${theme}.png`)]);
      }
    }
    console.log('PASS: scheduled reminder reaches the pet while the manager is open.');
    await bubble.locator('#bubble-close').click();
    await app.evaluate(async ({BrowserWindow}) => {
      const manager = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'Lappy');
      await new Promise(resolve => {manager.once(process.platform === 'win32' ? 'hide' : 'closed',resolve);manager.close();});
    });
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().filter(window => window.getTitle() === 'Lappy' && window.isVisible()).length), 0);
    const secondDue = new Date(2026,11,2,12,2).getTime();
    await advanceUntilVisible(secondDue, '主面板关闭后的到点提醒', 'Warm bubble with manager closed');
    await bubble.screenshot({path:path.join(output,'background-bubble.png')});
    console.log('PASS: scheduled reminder reaches the pet with the manager closed.');
    const body = await pet.evaluate(() => getPetBodyBounds());
    const area = await app.evaluate(({screen,BrowserWindow}) => screen.getDisplayMatching(BrowserWindow.getAllWindows().find(window => window.getTitle() === 'Desktop Pet').getBounds()).workArea);
    const positions = [
      ['center',(area.width-body.width)/2,(area.height-body.height)/2,'top'],
      ['top',(area.width-body.width)/2,0,'bottom'],
      ['bottom',(area.width-body.width)/2,area.height-body.height,'top'],
      ['left',0,(area.height-body.height)/2,'right'],
      ['right',area.width-body.width,(area.height-body.height)/2,'left'],
      ['top-left',0,0],['top-right',area.width-body.width,0],
      ['bottom-left',0,area.height-body.height],['bottom-right',area.width-body.width,area.height-body.height]
    ];
    const placements = [];
    for (const [name,x,y,expectedSide] of positions) {
      await app.evaluate(({BrowserWindow},position) => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'Desktop Pet').setPosition(position.x,position.y,false), {x:Math.round(area.x+x-body.left),y:Math.round(area.y+y-body.top)});
      let result;
      const deadline = Date.now()+2000;
      do {
        result = await app.evaluate(({BrowserWindow,screen},body) => {
          const pet = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'Desktop Pet').getBounds();
          const reminder = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'Lappy Reminder');
          const visual = {x:pet.x+body.left,y:pet.y+body.top,width:body.width,height:body.height};
          return {pet:visual,bubble:reminder.getBounds(),visible:reminder.isVisible(),area:screen.getDisplayMatching({x:Math.round(visual.x),y:Math.round(visual.y),width:Math.round(visual.width),height:Math.round(visual.height)}).workArea};
        },body);
        const {pet:p,bubble:b} = result;
        result.side = b.y+b.height <= p.y ? 'top' : b.y >= p.y+p.height ? 'bottom' : b.x+b.width <= p.x ? 'left' : b.x >= p.x+p.width ? 'right' : 'overlap';
        if ((!expectedSide || result.side === expectedSide) && result.side !== 'overlap') break;
        await new Promise(resolve => setTimeout(resolve,50));
      } while (Date.now()<deadline);
      const {bubble:b,area:a} = result;
      assert.ok(result.visible, `${name}: reminder is visible`);
      assert.ok(b.x >= a.x && b.y >= a.y && b.x+b.width <= a.x+a.width && b.y+b.height <= a.y+a.height, `${name}: bubble stays inside the usable screen`);
      if (expectedSide) assert.equal(result.side,expectedSide,`${name}: chooses clear side`);
      assert.notEqual(result.side,'overlap',`${name}: bubble does not cover the pet`);
      assert.equal(await bubble.locator('#reminder-bubble').evaluate(element => element.scrollWidth <= element.clientWidth+1 && element.scrollHeight <= element.clientHeight+1),true,`${name}: content is not clipped`);
      placements.push({name,...result});
    }
    fs.writeFileSync(path.join(output,'placements.json'),JSON.stringify(placements,null,2));
    console.log('PASS: default above, four edges, four corners, full content, live following.');
    const reopened = process.platform === 'win32' ? Promise.resolve(page) : app.waitForEvent('window');
    await bubble.locator('#bubble-open').click();
    const manager = await reopened;
    await manager.waitForSelector('#reminders-view.view-active');
    await manager.waitForSelector('.reminder-item');
    const saved = await manager.evaluate(() => window.desktopPet.getReminders([]));
    assert.equal(saved.length,2);
    assert.ok(saved.every(item => item.notifiedOn === 'once'),'closed-window delivery is saved');
    console.log('PASS: opening reminders from the bubble restores saved state.');
    await manager.evaluate(async () => {
      const items = await window.desktopPet.getReminders([]);
      await window.desktopPet.saveReminders([...items,
        {id:'queue-one',content:'同一时刻的第一条提醒',note:'这是较长的提醒详情，用来确认屏幕边缘的内容仍可完整阅读。'.repeat(12),date:'2026-12-02',time:'12:03'},
        {id:'queue-two',content:'同一时刻的第二条提醒',date:'2026-12-02',time:'12:03'}
      ]);
    });
    await app.evaluate(async ({BrowserWindow}) => {
      const pet = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'Desktop Pet');
      await new Promise(resolve => {pet.once('closed',resolve);pet.close();});
    });
    const createdPet = app.waitForEvent('window');
    await app.evaluate((_electron,now) => {global.__reminderTestNow=now;},new Date(2026,11,2,12,3).getTime());
    const newPet = await createdPet;
    await newPet.waitForSelector('#pet-video');
    await bubble.waitForFunction(() => document.querySelector('#bubble-content').textContent === '同一时刻的第一条提醒');
    assert.ok((await bubble.locator('#bubble-note').textContent()).length > 300);
    await bubble.screenshot({path:path.join(output,'long-reminder.png')});
    await bubble.locator('#bubble-close').click();
    await bubble.waitForFunction(() => document.querySelector('#bubble-content').textContent === '同一时刻的第二条提醒');
    await manager.waitForFunction(async () => (await window.desktopPet.getReminders([])).every(item => item.notifiedOn === 'once'));
    assert.deepEqual(errors,[]);
    const logPath = process.platform === 'win32' ? 'profile/logs/main.log' : 'Library/Logs/Desktop Lappland/main.log';
    const logs = fs.readFileSync(path.join(profile,logPath),'utf8');
    assert.doesNotMatch(logs,/reminder:error|process:unhandledRejection|process:uncaughtException/);
    console.log('PASS: cold pet creation, long details, same-time reminder queue, no renderer or delivery errors.');
  } finally {
    if (app) await app.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error => { console.error(error);process.exitCode=1; });
