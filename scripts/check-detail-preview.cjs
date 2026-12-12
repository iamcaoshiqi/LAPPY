const { _electron: electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root, 'output/playwright/detail-preview');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-detail-'));
fs.mkdirSync(output, { recursive: true });
const bootstrap = path.join(temp, 'bootstrap.cjs');
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(temp)};app.setPath('userData',${JSON.stringify(path.join(temp, 'profile'))});require(${JSON.stringify(path.join(root, 'src/main.js'))});`);

(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [bootstrap] });
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    for (const [width, height] of [[1020, 740], [1487, 1058]]) {
      await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows().find(win => win.getTitle() === 'Lappy').setContentSize(...size), [width, height]);
      for (const theme of ['light', 'dark']) {
        await page.locator(`.theme-control [data-theme-choice="${theme}"]`).click();
        await page.locator('.nav-item[data-view="home"]').click();
        const homeSrc = await page.locator('.home-art img').getAttribute('src');
        await page.locator('#home-detail').click();
        assert.equal(await page.locator('#operator-banner img').getAttribute('src'), homeSrc, 'detail uses the selected illustration');
        // Constrain the scrollport to exercise scrolling even when all four actions fit.
        await page.locator('.detail-scroll').evaluate(el => { el.style.maxHeight = '280px'; });
        const headingBefore = await page.locator('.detail-heading').boundingBox();
        const artBefore = await page.locator('#operator-banner').boundingBox();
        await page.locator('.detail-scroll').evaluate(el => { el.scrollTop = 160; });
        assert.ok((await page.locator('.detail-heading').boundingBox()).y < headingBefore.y - 50, 'UI scrolls');
        assert.deepEqual(await page.locator('#operator-banner').boundingBox(), artBefore, 'full-page artwork stays fixed while controls scroll');
        await page.locator('.detail-scroll').evaluate(el => { el.style.maxHeight = ''; el.scrollTop = 0; });
        assert.equal(await page.locator('#action-preview').count(), 0, 'no separate preview panel');
        await page.waitForFunction(() => document.querySelector('.asset-row.active video')?.currentTime > 0);
        assert.equal(await page.locator('.asset-row[aria-pressed="true"]').count(), 1);
        await page.screenshot({ path: path.join(output, `detail-${theme}-${width}.png`), animations: 'disabled' });
      }
    }
    const catalog = await page.evaluate(() => window.desktopPet.getOperators());
    for (const op of catalog.operators) {
      await page.locator('#back-to-list').click();
      await page.locator(`.operator-card[data-operator-id="${op.id}"]`).click();
      for (const action of op.actions) {
        const row = page.locator(`.asset-row[data-action-id="${action.id}"]`);
        await row.click();
        await page.waitForFunction(src => {
          const video = document.querySelector('.asset-row.active video');
          return video?.currentSrc === src && video.currentTime > 0 && !video.hidden;
        }, action.src);
        assert.equal(await page.locator('.asset-row[aria-pressed="true"]').count(), 1);
        assert.equal(await row.getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('#asset-list video').count(), 1, 'only selected action decodes video');
        const bounds = action.previewLayout;
        assert.ok(bounds && bounds.width > 0 && bounds.height > 0, 'action has measured content bounds');
        const crop = await row.locator('video').evaluate((video, bounds) => {
          const rect = video.getBoundingClientRect();
          const frame = video.parentElement.getBoundingClientRect();
          return {
            x: rect.x + bounds.left * rect.width / video.videoWidth,
            y: rect.y + bounds.top * rect.height / video.videoHeight,
            width: bounds.width * rect.width / video.videoWidth,
            height: bounds.height * rect.height / video.videoHeight,
            frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
          };
        }, bounds);
        for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(crop[key] - crop.frame[key]) < 1, `${op.id}/${action.id}: cropped video aligns with poster`);
        if (op.id === 'lappland_skin_ezdy' && action.id === 'relax') {
          await page.screenshot({ path: path.join(output, 'lappland-skin-dark.png'), animations: 'disabled' });
        }
      }
    }
    // Fast changes must not let the previous play promise overwrite the new state.
    await page.evaluate(() => {
      for (const id of ['relax', 'sleep', 'sit', 'interact', 'relax']) document.querySelector(`[data-action-id="${id}"]`).click();
    });
    await page.waitForFunction(() => document.querySelector('[data-action-id="relax"] video')?.currentTime > 0);
    const relax = page.locator('.asset-row[data-action-id="relax"]');
    await relax.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.asset-row.active video')?.currentTime > 0);
    assert.notEqual(await relax.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
    // A missing file exposes an in-card retry, and selecting the card loads its real file again.
    await page.locator('#preview-video').evaluate(video => { video.src = 'file:///missing-lappy-preview.webm'; });
    await page.waitForFunction(() => document.querySelector('.asset-row.active').textContent.includes('重试'));
    await relax.click();
    await page.waitForFunction(() => document.querySelector('.asset-row.active video')?.currentTime > 0);
    assert.ok(!(await relax.textContent()).includes('重试'));
    await page.locator('.nav-item[data-view="home"]').click();
    assert.ok(await page.locator('#preview-video').evaluate(video => video.paused), 'leaving detail stops playback');
    assert.deepEqual(errors, []);
    console.log('PASS: large home/detail artwork, fixed background during UI scroll, light/dark at 2 sizes, all in-card videos and crop alignment, rapid switching, keyboard, retry and pause on exit.');
  } finally {
    await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
