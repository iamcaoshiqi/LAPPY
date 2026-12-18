const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root, 'output/playwright/artwork-composition');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-artwork-'));
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(profile, 'boot.cjs'), `const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(profile + '/profile')});require(${JSON.stringify(root + '/src/main.js')});`);

async function checkQuickSwitches(page) {
  const slots = page.locator('.home-portrait');
  const waitForSelection = () => page.waitForFunction(() => {
    const image = document.querySelector('.home-art img');
    return image?.complete && image.naturalWidth > 0 && image.currentSrc === homeOperator().artworkSrc;
  });
  await waitForSelection();
  const artId = () => page.locator('.home-art').getAttribute('data-artwork');
  assert.equal(await artId(), 'lappland');
  // Hold the second slot's real decode while we switch back or select a third slot.
  for (const nextSlot of [0, 2]) {
    const { before, during } = await page.evaluate(() => {
      const slot = document.querySelectorAll('.home-portrait')[1];
      const source = operators.find(op => op.id === slot.dataset.operatorId).artworkSrc;
      const decode = HTMLImageElement.prototype.decode;
      const gate = Promise.withResolvers();
      let delayed;
      HTMLImageElement.prototype.decode = function () {
        const ready = decode.call(this);
        if (this.src !== source) return ready;
        delayed = Promise.all([ready, gate.promise]);
        return delayed;
      };
      window.finishSlowArtwork = async () => {
        HTMLImageElement.prototype.decode = decode;
        gate.resolve();
        await delayed;
        await new Promise(resolve => requestAnimationFrame(resolve));
      };
      const frame = () => {
        const image = document.querySelector('.home-art img');
        return { source: image.currentSrc, placement: image.getBoundingClientRect().toJSON(), ready: image.complete };
      };
      const before = frame();
      slot.click();
      return { before, during: frame() };
    });
    assert.deepEqual(during, before, 'keep the visible artwork and its placement together during a switch');
    await slots.nth(nextSlot).click();
    await waitForSelection();
    await page.evaluate(() => window.finishSlowArtwork());
    if (!nextSlot) assert.equal(await artId(), 'lappland');
    assert.ok(await page.evaluate(() => document.querySelector('.home-art img').currentSrc === homeOperator().artworkSrc),
      'a late decode must not replace the most recent selection');
  }
  for (const slot of [3, 1, 2, 0]) {
    await slots.nth(slot).click();
    await waitForSelection();
  }
}

(async () => {
  const app = await _electron.launch({ executablePath: require('electron'), args: [profile + '/boot.cjs'] });
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    await checkQuickSwitches(page);
    assert.equal(await page.locator('.home-heading #home-show-pet').count(), 1);
    const { operators } = await page.evaluate(() => window.desktopPet.getOperators());
    async function verifyComposition(selector, source, label) {
      await page.waitForFunction(({selector, source}) =>
        document.querySelector(selector + ' img')?.currentSrc === source, {selector, source});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const result = await page.locator(selector).evaluate(el => {
        const image = el.querySelector('img').getBoundingClientRect();
        const canvas = el.getBoundingClientRect();
        const view = el.closest('.view');
        const home = view.id === 'home-view';
        const heading = view.querySelector(home ? '.home-heading' : '.detail-heading').getBoundingClientRect();
        const signature = view.querySelector('#home-english.has-signature')?.getBoundingClientRect();
        const lower = home ? view.querySelector('.home-bottom').getBoundingClientRect() : null;
        const right = home ? view.querySelector('.today-panel').getBoundingClientRect().left : view.getBoundingClientRect().right;
        const composition = el.artworkComposition;
        const [l, t, r, b] = composition[home ? 'home' : 'detail'].focus ?? composition.focus;
        return {
          rightGap: home ? innerWidth - canvas.right : 0,
          safe: !home || (view.querySelector('#home-show-pet').getBoundingClientRect().bottom < lower.top &&
            view.querySelector('#home-detail').getBoundingClientRect().right <= heading.right + 1 &&
            image.width >= canvas.width * 0.78),
          subject: { x: image.x + l * image.width, y: image.y + t * image.height, right: image.x + r * image.width, bottom: image.y + b * image.height },
          gap: { x: Math.max(heading.right, signature?.right ?? 0) + 14, y: view.getBoundingClientRect().top + 4, right: right - (home ? 14 : 26), bottom: home ? lower.top - 14 : canvas.bottom - 26 },
          canvasWidth: canvas.width, canvasHeight: canvas.height, viewWidth: view.clientWidth, imageWidth: image.width,
          fade: getComputedStyle(el, '::after').backgroundImage
        };
      });
      const { subject: s, gap: g } = result;
      assert.ok(result.safe, label + ' needs room for the portrait and actions');
      const tolerance = 0.5;
      assert.ok(Math.abs(result.rightGap) <= tolerance, `${label}: artwork stops ${result.rightGap}px from the window edge`);
      assert.ok(s.x >= g.x - tolerance && s.y >= g.y - tolerance && s.right <= g.right + tolerance && s.bottom <= g.bottom + tolerance,
        `${label}: focal subject encroaches on the UI gutters ${JSON.stringify({s,g})}`);
      assert.ok(result.canvasWidth >= result.viewWidth, `${label}: background must span the page`);
      // A compact window can reach the available width between controls before the page-size target.
      const fillsAvailableWidth = Math.abs((s.right - s.x) - (g.right - g.x)) <= tolerance;
      const fillsAvailableHeight = Math.abs((s.bottom - s.y) - (g.bottom - g.y)) <= tolerance;
      assert.ok(result.imageWidth >= Math.min(result.viewWidth * 0.75, result.canvasHeight * 0.9) || fillsAvailableWidth || fillsAvailableHeight,
        `${label}: artwork became too small for the available space`);
      assert.match(result.fade, /linear-gradient/, `${label}: readability fade missing`);
    }
    const quick = process.argv.includes('--quick');
    const entries = quick ? operators.filter(op => ['wisadel', 'lappland', 'angelina', 'amiya', 'splappland', 'kaltsit_esperanta', 'spangelina', 'amiya_skin_hydz'].includes(op.id)) : operators;
    const sizes = quick ? [[1020, 708]] : [[1020, 708], [1487, 1018], [1200, 800]];
    for (const [width, height] of sizes) {
      await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Lappy').setContentSize(...size), [width, height]);
      assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [width, height], 'actual viewport matches requested size');
      for (const op of entries) {
        await page.locator('.nav-item[data-view="home"]').click();
        await page.evaluate(id => { homeOperatorId = id; renderWorkbench(); }, op.id);
        for (const view of ['home', 'detail']) {
          if (view === 'detail') await page.locator('#home-detail').click();
          const selector = view === 'home' ? '.home-art' : '.detail-art';
          await verifyComposition(selector, op.artworkSrc, `${op.id}/${view}/${width}`);
          for (const theme of ['light', 'dark']) {
            await page.evaluate(async theme => {
              await window.desktopPet.setPreferences({ appearance: theme });
              appearance = theme; applyAppearance();
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            }, theme);
            await page.waitForFunction(theme => document.documentElement.dataset.appearance === theme, theme);
            await page.screenshot({ path: path.join(output, `${op.id}-${view}-${theme}-${width}.png`), animations: 'disabled' });
          }
        }
      }
    }
    // A wider, shorter content area must retain an appropriately large portrait
    // without pushing the focal subject behind the controls.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Lappy').setContentSize(1200, 800));
    for (const id of ['wisadel', 'deepcolor']) {
      const source = operators.find(op => op.id === id).artworkSrc;
      await page.locator('.nav-item[data-view="home"]').click();
      await page.evaluate(id => { homeOperatorId = id; renderWorkbench(); }, id);
      for (const view of ['home', 'detail']) {
        if (view === 'detail') await page.locator('#home-detail').click();
        const selector = view === 'home' ? '.home-art' : '.detail-art';
        await page.locator('#sidebar-toggle').click();
        await verifyComposition(selector, source, `${id}/${view}/sidebar-collapsed`);
        await page.screenshot({ path: path.join(output, `${id}-${view}-sidebar-collapsed.png`), animations: 'disabled' });
        await page.locator('#sidebar-toggle').click();
        await verifyComposition(selector, source, `${id}/${view}/sidebar-restored`);
      }
    }
    assert.deepEqual(errors, []);
    console.log(`PASS: four quick slots, delayed and cancelled artwork switches; ${entries.length} operators × home/detail × ${sizes.length} verified sizes × light/dark; focal subjects clear of UI, sidebar resize, no renderer errors.`);
  } finally { await app.close(); fs.rmSync(profile, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
