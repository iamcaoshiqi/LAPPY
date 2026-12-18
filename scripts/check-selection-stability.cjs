const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-selection-'));
const bootstrap = path.join(profile, 'bootstrap.cjs');
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(root+'/src/main.js')});`);
(async () => {
  const app = await _electron.launch({ executablePath: require('electron'), args: [bootstrap] });
  const failures = [];
  try {
    const page = await app.firstWindow();
    await page.waitForSelector('.home-portrait');
    const ids = () => page.locator('.home-portrait').evaluateAll(els => els.map(el => el.dataset.operatorId));
    const choose = async id => {
      await page.locator('#home-browse').click();
      await page.locator('#home-picker-search').fill(id);
      await page.locator('.home-picker-choice').first().click();
      await page.waitForFunction(() => !document.querySelector('#home-picker').open && document.querySelector('#home-browse').getAttribute('aria-expanded') === 'false');
    };
    try {
      await choose('ulpianus');
      const first = await ids();
      await choose('angelina');
      const second = await ids();
      assert.equal(second[first.indexOf('ulpianus')], 'angelina', 'new selection replaces the currently selected slot');
      assert.equal(second.filter((id, i) => id !== first[i]).length, 1, 'only one slot changes');
      await page.locator('.home-portrait').nth(1).click();
      assert.deepEqual(await ids(), second, 'selecting an existing choice preserves all slots');
      await page.reload();
      await page.waitForSelector('.home-portrait');
      assert.deepEqual(await ids(), second, 'all slots survive reload');
      assert.equal(await page.locator('#home-portraits').evaluate(el => el.parentElement.querySelector('h2').textContent), '快速选择');
      console.log('PASS: quick choices retain slots and survive reload');
    } catch (error) { failures.push(error.message); }
    await page.locator('#home-detail').click();
    await page.waitForFunction(() => document.querySelector('#preview-video')?.currentTime > 0);
    for (const size of [[1020, 740], [1487, 1058]]) {
      await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows().find(win => win.getTitle() === 'Lappy').setContentSize(...size), size);
      for (const actionId of ['interact', 'sit', 'sleep', 'relax']) {
        const samples = await page.evaluate(async actionId => {
          const row = document.querySelector(`[data-action-id="${actionId}"]`);
          const read = () => [row, document.querySelector('.asset-frame'), document.querySelector('#select-action')].map(el => {
            const r = el.getBoundingClientRect();
            return r.x + r.width / 2;
          });
          const frames = [read()];
          row.click();
          frames.push(read());
          for (let i = 0; i < 30; i++) { await new Promise(requestAnimationFrame); frames.push(read()); }
          return frames;
        }, actionId);
        const shifts = samples[0].map((_, i) => Math.max(...samples.map(s => s[i])) - Math.min(...samples.map(s => s[i])));
        console.log(size.join('x'), actionId, 'horizontal movement (action, sprite, apply button):', shifts);
        try { assert.ok(shifts.every(shift => shift < 1), 'action selection shifts horizontally'); }
        catch (error) { failures.push(error.message); }
      }
    }
    assert.deepEqual(failures, []);
  } finally { await app.close(); fs.rmSync(profile, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
