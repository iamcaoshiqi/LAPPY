const selectTheme = require('./select-theme.cjs');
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
        await selectTheme(page, theme);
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
        assert.equal(await page.locator('.detail-stage video').count(), 1);
        await page.waitForFunction(() => document.querySelector('#preview-video')?.currentTime > 0);
        assert.equal(await page.locator('.asset-row[aria-pressed="true"]').count(), 1);
        await page.screenshot({ path: path.join(output, `detail-${theme}-${width}.png`), animations: 'disabled' });
      }
    }
    const catalog = await page.evaluate(() => window.desktopPet.getOperators());
    const next = page.getByRole('button', { name: '查看下一个', exact: true });
    async function checkDetail(op) {
      assert.equal(await page.locator('#detail-name').textContent(), op.name);
      assert.equal(await page.locator('#detail-skin').textContent(), op.avatarSubtitle);
      await page.waitForFunction(({art, video}) => {
        const preview = document.querySelector('#preview-video');
        return document.querySelector('#operator-banner img')?.currentSrc === art &&
          preview.currentSrc === video && !preview.hidden && !preview.paused;
      }, { art: op.artworkSrc, video: op.actions.find(action => action.id === 'relax').src });
    }
    assert.doesNotMatch(await page.locator('#operator-detail-page').innerText(), /PRTS\.WIKI|欣赏立绘/);
    const start = await page.locator('#operator-banner').getAttribute('data-artwork');
    const index = catalog.operators.findIndex(op => op.id === start);
    const arrow = next.locator('svg');
    const restingBox = await arrow.boundingBox();
    const nextBox = await next.boundingBox();
    assert.ok(restingBox.y + restingBox.height / 2 < nextBox.y + nextBox.height / 2, 'arrow sits slightly above center');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await next.hover();
    assert.equal(await arrow.evaluate(el => getComputedStyle(el).animationIterationCount), 'infinite');
    await page.mouse.move(10, 10);
    assert.deepEqual(await arrow.boundingBox(), restingBox, 'arrow realigns on pointer exit');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await next.hover();
    assert.equal(await arrow.evaluate(el => getComputedStyle(el).animationName), 'none');
    await next.click();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await checkDetail(catalog.operators[(index + 1) % catalog.operators.length]);
    await page.keyboard.press('ArrowDown');
    await checkDetail(catalog.operators[(index + 2) % catalog.operators.length]);
    assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
    assert.equal(await arrow.evaluate(el => getComputedStyle(el).animationIterationCount), 'infinite', 'hover continues after ArrowDown');
    await page.emulateMedia({ reducedMotion: null });
    await page.locator('[data-action-id="sit"]').click();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.ok(await next.evaluate(el => el === document.activeElement && getComputedStyle(el).textDecorationLine === 'underline'));
    await page.keyboard.press('ArrowDown');
    await checkDetail(catalog.operators[(index + 3) % catalog.operators.length]);
    assert.ok(await next.evaluate(el => !el.matches(':focus-visible')));
    const fallback = await page.evaluate(async () => {
      const banner = document.querySelector('#operator-banner');
      const op = operators.find(item => item.id === 'aphrissa');
      const decode = HTMLImageElement.prototype.decode;
      try {
        HTMLImageElement.prototype.decode = async function () {
          await decode.call(this);
          if (this.src === op.artworkSrc) throw new DOMException('decode interrupted', 'EncodingError');
        };
        await ArtworkLayout.renderArtwork(banner, op);
        const retained = banner.firstElementChild.currentSrc === op.artworkSrc;
        await ArtworkLayout.renderArtwork(banner, {...op, artworkSrc:'file:///missing-lappy-artwork.png'});
        return [retained, banner.firstElementChild.currentSrc.endsWith('/operator-placeholder.svg')];
      } finally {
        HTMLImageElement.prototype.decode = decode;
      }
    });
    assert.deepEqual(fallback, [true, true], 'only missing artwork uses the placeholder');
    await page.locator('#back-to-list').click();
    assert.ok(await page.locator('#home-detail').evaluate(el => el === document.activeElement));
    await page.locator('.nav-item[data-view="operator"]').click();
    await page.locator('#operator-search').fill('阿米娅');
    const matches = catalog.operators.filter(op => op.name === '阿米娅');
    await page.locator('.operator-card').last().click();
    await page.keyboard.press('ArrowDown');
    await checkDetail(matches[0]);
    for (const outfit of matches.slice(1)) {
      await next.click();
      await checkDetail(outfit);
    }
    await page.locator('#back-to-list').click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.operatorId), matches.at(-1).id);
    await page.locator('#operator-search').fill('');
    for (const op of catalog.operators) {
      await page.locator(`.operator-card[data-operator-id="${op.id}"]`).click();
      if (op.id === 'ptilopsis') {
        await selectTheme(page, 'light');
        await checkDetail(op);
        await page.screenshot({path: path.join(output, 'ptilopsis-light.png'), animations: 'disabled'});
        await selectTheme(page, 'dark');
      }
      for (const action of op.actions) {
        const row = page.locator(`.asset-row[data-action-id="${action.id}"]`);
        await row.click();
        assert.equal(await page.locator('#select-action').textContent(), '设为桌宠');
        await page.waitForFunction(src => {
          const video = document.querySelector('#preview-video');
          return video?.currentSrc === src && video.currentTime > 0 && !video.hidden;
        }, action.src);
        assert.equal(await page.locator('.asset-row[aria-pressed="true"]').count(), 1);
        assert.equal(await row.getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('#operator-detail-page video').count(), 1, 'only selected action decodes video');
        const bounds = action.previewLayout;
        assert.ok(bounds && bounds.width > 0 && bounds.height > 0, 'action has measured content bounds');
        assert.equal(await page.locator('#preview-poster').getAttribute('src'), action.previewSrc);
        const crop = await page.locator('#preview-video').evaluate((video, bounds) => {
          const rect = video.getBoundingClientRect();
          const frame = video.parentElement.getBoundingClientRect();
          const stage = document.querySelector('.detail-stage');
          const available = stage.getBoundingClientRect();
          const base = Math.min(stage.clientHeight * .82 / Math.max(bounds.height,390), stage.clientWidth * .84 / bounds.width, .68);
          return {
            zoom: frame.width / (bounds.width * base),
            centerX: (frame.left + frame.width / 2 - available.left) / available.width,
            inside: frame.left >= available.left && frame.right <= available.right &&
              frame.top >= available.top && frame.bottom <= available.bottom,
            x: rect.x + bounds.left * rect.width / video.videoWidth,
            y: rect.y + bounds.top * rect.height / video.videoHeight,
            width: bounds.width * rect.width / video.videoWidth,
            height: bounds.height * rect.height / video.videoHeight,
            frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
          };
        }, bounds);
        assert.ok(crop.inside, op.id + '/' + action.id + ' fits');
        assert.ok(Math.abs(crop.centerX - .35) < .001, 'all actions share the left-shifted center');
        const zoom = .65 * ({ sleep:1.15, interact:1.12 }[action.id] || 1);
        assert.ok(Math.abs(crop.zoom - zoom) < .001);
        for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(crop[key] - crop.frame[key]) < 1, `${op.id}/${action.id}: cropped video aligns with poster`);
        if (op.id === 'lappland_skin_ezdy' && action.id === 'relax') {
          await page.screenshot({ path: path.join(output, 'lappland-skin-dark.png'), animations: 'disabled' });
        }
      }
      if (op !== catalog.operators.at(-1)) {
        await page.locator('#back-to-list').click();
        assert.equal(await page.evaluate(() => document.activeElement.dataset.operatorId), op.id);
      }
    }
    // Fast changes must not let the previous play promise overwrite the new state.
    await page.evaluate(() => {
      for (const id of ['relax', 'sleep', 'sit', 'interact', 'relax']) document.querySelector(`[data-action-id="${id}"]`).click();
    });
    await page.waitForFunction(() => document.querySelector('.asset-row.active').dataset.actionId === 'relax' && document.querySelector('#preview-video').currentTime > 0);
    const relax = page.locator('.asset-row[data-action-id="relax"]');
    await relax.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#preview-video')?.currentTime > 0);
    assert.notEqual(await relax.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.locator('.asset-row.active').getAttribute('data-action-id'), 'sleep');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('#preview-video').currentTime > 0);
    // A failed load preserves the poster and exposes a retry button.
    await page.locator('#preview-video').evaluate(video => { video.src = 'file:///missing-lappy-preview.webm'; });
    await page.locator('#preview-retry').click();
    await page.waitForFunction(() => document.querySelector('#preview-video')?.currentTime > 0);
    assert.ok(await page.locator('#preview-retry').isHidden());
    await page.locator('.nav-item[data-view="home"]').click();
    assert.ok(await page.locator('#preview-video').evaluate(video => video.paused), 'leaving detail stops playback');
    assert.deepEqual(errors, []);
    console.log('PASS: detail labels, next button and ArrowDown, filtered wraparound, return navigation, fixed artwork, light/dark at 2 sizes, all action videos and crop alignment, rapid switching, keyboard, retry and pause on exit.');
  } finally {
    await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
