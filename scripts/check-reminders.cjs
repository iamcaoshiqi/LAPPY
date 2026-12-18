const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root, 'output/playwright/reminders');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-reminders-'));
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(profile, 'boot.cjs'), `const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile, 'profile'))});const NativeDate=Date;global.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[${new Date(2026,11,2,12).getTime()}]));}static now(){return ${new Date(2026,11,2,12).getTime()};}};require(${JSON.stringify(path.join(root, 'src/main.js'))});`);

(async () => {
  let app;
  try {
    console.log('Launching isolated reminder check…');
    app = await _electron.launch({ executablePath: require('electron'), args: [path.join(profile, 'boot.cjs')], timeout:30000 });
    const page = await app.firstWindow({timeout:20000});
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    console.log('Renderer ready; checking schedules and layout…');
    await page.clock.setFixedTime(new Date(2026, 11, 2, 12));
    await page.evaluate(() => {
      reminders = [
        {id:'tomorrow',date:'2026-12-03',time:'00:32',content:'收衣服',note:'睡前记得收好阳台上的衣服',daily:false},
        {id:'late',date:'2026-12-02',time:'23:56',content:'整理明天要用的物品',note:'钥匙、耳机和充电器',daily:false},
        {id:'daily',date:'2025-01-01',time:'14:00',content:'领取每日任务奖励',note:'每天打开游戏时顺手完成',daily:true},
        {id:'tonight',date:'2026-12-02',time:'23:55',content:'给绿植浇水',daily:false},
        {id:'completed',date:'2026-12-02',time:'09:00',content:'整理桌面',daily:false,completedOn:'2026-12-02'}
      ];
      hideExpiredToggle.checked = false;
      saveReminders();
      setActiveView('reminders');
    });
    const titles = () => page.locator('.reminder-copy > strong').allTextContents();
    const row = title => page.locator('.reminder-item').filter({has:page.locator('.reminder-copy > strong', {hasText:title})});
    const expected = ['整理桌面','领取每日任务奖励','给绿植浇水','整理明天要用的物品','收衣服'];
    assert.deepEqual(await titles(), expected, 'date takes precedence over time and completion');
    assert.deepEqual(await page.locator('.reminder-date').allTextContents(), ['2026/12/02','2026/12/02','2026/12/02','2026/12/02','2026/12/03']);
    assert.equal(await row('收衣服').locator('time').getAttribute('datetime'), '2026-12-03T00:32');

    for (const [width,height] of [[1487,1018],[1020,708]]) {
      await app.evaluate(({BrowserWindow}, size) => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'Lappy').setContentSize(...size), [width,height]);
      assert.deepEqual(await page.evaluate(() => [innerWidth,innerHeight]), [width,height]);
      for (const theme of ['light','dark']) {
        await selectTheme(page, theme);
        await page.waitForFunction(theme => document.documentElement.dataset.appearance === theme, theme);
        const badges = await page.evaluate(() => Object.fromEntries(['once','daily','completed'].map(type => {
          const style = getComputedStyle(document.querySelector(`.reminder-badge--${type}`));
          return [type, {color:style.color,background:style.backgroundColor}];
        })));
        assert.notDeepEqual(badges.once, badges.daily, `${theme}: repeat badges are visually distinct`);
        assert.notDeepEqual(badges.completed, badges.once, `${theme}: completed badge is distinct`);
        const overflow = await page.locator('.reminder-item').evaluateAll(rows => rows.flatMap(row => {
          const bounds = row.getBoundingClientRect();
          return [...row.querySelectorAll('.reminder-schedule,.reminder-copy,.reminder-actions,.reminder-badge,.reminder-icon-button')].filter(child => {
            const rect = child.getBoundingClientRect();
            return rect.left < bounds.left || rect.right > bounds.right || child.scrollWidth > child.clientWidth + 1;
          }).map(child => child.className);
        }));
        assert.deepEqual(overflow, [], `${width}/${theme}: row content fits`);
        await page.screenshot({path:path.join(output, `reminders-${theme}-${width}.png`),animations:'disabled'});
        if (width === 1487 && theme === 'dark') {
          await page.locator('.reminder-list-panel').screenshot({path:path.join(output, 'reminder-list-dark.png'),animations:'disabled'});
        }
      }
    }
    for (const action of ['编辑','删除']) {
      const button = row('收衣服').getByRole('button', {name:`${action} 收衣服`,exact:true});
      assert.equal((await button.textContent()).trim(), '', 'actions use icons');
      assert.equal(await button.locator('svg').count(), 1);
      assert.ok(await button.getAttribute('title'), 'icons have hover hints');
    }
    console.log('Layouts captured; checking reminder actions…');
    await row('收衣服').getByRole('button', {name:'编辑 收衣服',exact:true}).click();
    assert.equal(await page.locator('#reminder-content').inputValue(), '收衣服');
    await page.locator('#reminder-date').fill('2026-12-02');
    await page.locator('#reminder-time').fill('23:00');
    await page.locator('#save-reminder').click();
    assert.deepEqual(await titles(), ['整理桌面','领取每日任务奖励','收衣服','给绿植浇水','整理明天要用的物品'], 'edited schedule reorders immediately');
    assert.equal(await row('收衣服').locator('.reminder-date').textContent(), '2026/12/02');
    await row('领取每日任务奖励').getByRole('button', {name:'完成 领取每日任务奖励',exact:true}).click();
    assert.equal(await row('领取每日任务奖励').locator('.reminder-badge--completed').textContent(), '已完成');
    assert.equal(await row('领取每日任务奖励').locator('.reminder-badge--daily').textContent(), '每天');
    assert.equal(await page.locator('#completed-count').textContent(), '02');
    assert.deepEqual(await titles(), ['整理桌面','领取每日任务奖励','收衣服','给绿植浇水','整理明天要用的物品']);
    await page.reload();
    await page.waitForSelector('.home-portrait');
    await page.locator('.nav-item[data-view="reminders"]').click();
    assert.equal(await row('收衣服').locator('.reminder-time').textContent(), '23:00', 'edited time persists');
    assert.equal(await row('领取每日任务奖励').locator('.completion-toggle').getAttribute('aria-pressed'), 'true', 'completion persists');
    await row('收衣服').getByRole('button', {name:'删除 收衣服',exact:true}).click();
    await page.locator('#delete-reminder-dialog button[value="cancel"]').click();
    assert.equal(await row('收衣服').count(), 1, 'cancel preserves reminder');
    await row('收衣服').getByRole('button', {name:'删除 收衣服',exact:true}).click();
    await page.locator('#delete-reminder-dialog button[value="delete"]').click();
    assert.equal(await row('收衣服').count(), 0, 'delete removes selected reminder');
    assert.equal(await page.locator('.reminder-item').count(), 4);
    await page.clock.setFixedTime(new Date(2026, 11, 3, 0, 1));
    await page.evaluate(() => renderReminders());
    assert.equal(await row('领取每日任务奖励').locator('.reminder-date').textContent(), '2026/12/03', 'daily date advances at midnight');
    assert.equal(await row('领取每日任务奖励').locator('.completion-toggle').getAttribute('aria-pressed'), 'false', 'daily completion resets');
    assert.equal((await titles()).at(-1), '领取每日任务奖励', 'daily reminder moves after prior date reminders');
    assert.deepEqual(errors, []);
    console.log('PASS: chronological dates, daily rollover, themed tags, icon actions, edit/complete/delete persistence, two window sizes; no renderer errors.');
  } finally {
    if (app) await app.close();
    fs.rmSync(profile, {recursive:true,force:true});
  }
})().catch(error => { console.error(error);process.exitCode = 1; });
