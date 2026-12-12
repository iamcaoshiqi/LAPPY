const { _electron: electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root, 'output/resource-mapping-full/runtime');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-mapping-ui-'));
fs.mkdirSync(output, { recursive: true });
const bootstrap = path.join(temp, 'bootstrap.cjs');
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(temp)};app.setPath('userData',${JSON.stringify(path.join(temp, 'profile'))});require(${JSON.stringify(path.join(root, 'src/main.js'))});`);
(async () => {
  const app = await electron.launch({
    executablePath: process.env.LAPPY_EXECUTABLE || require('electron'),
    args: process.env.LAPPY_EXECUTABLE ? [`--user-data-dir=${path.join(temp, 'profile')}`] : [bootstrap]
  });
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    const { operators } = await page.evaluate(() => window.desktopPet.getOperators());
    const mapped = operators.filter(op => !op.resourceNotice);
    assert.equal(operators.length, require('../src/data/operator-catalog.json').entries.length);
    assert.equal(mapped.length, operators.length);
    assert.ok(mapped.every(op => op.resourceOperatorId === op.id && !op.artworkMissing));
    const loaded = await page.evaluate(async operators => {
      const results = [];
      for (const op of operators) {
        for (const action of op.actions) {
          const video = document.createElement('video');
          video.muted = true;
          video.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;pointer-events:none';
          document.body.append(video);
          const result = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`timeout ${op.id}/${action.id}`)), 15000);
            // Wait for a presented frame; loadeddata alone may still draw an empty canvas.
            video.requestVideoFrameCallback(() => {
              clearTimeout(timer);
              const canvas = document.createElement('canvas');
              canvas.width = video.videoWidth; canvas.height = video.videoHeight;
              const context = canvas.getContext('2d');
              context.drawImage(video, 0, 0);
              const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
              let transparent = 0, visible = 0;
              for (let i = 3; i < pixels.length; i += 4) {
                if (pixels[i] === 0) transparent++;
                if (pixels[i] > 24) visible++;
              }
              resolve({ id: op.id, action: action.id, width: video.videoWidth, height: video.videoHeight, transparent, visible, src: video.src });
            });
            video.onerror = () => { clearTimeout(timer); reject(new Error(`decode ${op.id}/${action.id}: ${video.error?.message}`)); };
            video.src = action.src;
            video.play().catch(error => { clearTimeout(timer); reject(error); });
          });
          video.pause();
          video.removeAttribute('src'); video.load();
          video.remove();
          results.push(result);
        }
      }
      return results;
    }, mapped);
    assert.equal(loaded.length, operators.length * 4);
    fs.writeFileSync(path.join(output, 'video-loads.json'), JSON.stringify(loaded, null, 2));
    assert.ok(loaded.every(row => row.width > 0 && row.height > 0 && row.visible > 0));
    const opaqueVideos = loaded.filter(row => !row.transparent).map(({ id, action }) => ({ id, action }));
    const images = [];
    const petChecks = [];
    for (const { id } of mapped) {
      const op = operators.find(op => op.id === id);
      const imageSizes = await page.evaluate(async op => {
        const sizes = [];
        for (const src of [op.portraitSrc, op.artworkSrc, ...op.actions.map(action => action.previewSrc)]) {
          const img = new Image(); img.src = src; await img.decode();
          sizes.push({ src, width: img.naturalWidth, height: img.naturalHeight });
        }
        return sizes;
      }, op);
      assert.ok(imageSizes.every(({ width, height }) => width > 0 && height > 0));
      images.push(...imageSizes);
      await page.locator('.nav-item[data-view="operator"]').click();
      await page.locator(`.operator-card[data-operator-id="${id}"]`).click();
      await page.waitForFunction(src => {
        const video = document.querySelector('#preview-video');
        return video.readyState >= 2 && video.currentSrc === src;
      }, op.actions[0].src);
      assert.equal(await page.locator('#detail-resource-notice').isVisible(), false);
      assert.ok((await page.locator('#preview-video').getAttribute('src')).toLowerCase().includes(`/${id}/`));
      await page.waitForFunction(src => document.querySelector('#operator-banner img')?.currentSrc === src, op.artworkSrc);
      for (const action of op.actions) {
        assert.equal(await page.locator(`.asset-row[data-action-id="${action.id}"] img`).getAttribute('src'), action.previewSrc);
        await page.locator(`.asset-row[data-action-id="${action.id}"]`).click();
        await page.waitForFunction(src => {
          const video = document.querySelector('#preview-video');
          return video.readyState >= 2 && video.currentSrc === src && video.currentTime > 0;
        }, action.src);
        const existingPet = app.windows().find(win => win.url().includes('/pet/pet.html'));
        const petReady = existingPet ? Promise.resolve(existingPet) : app.waitForEvent('window');
        await page.locator('#select-action').click();
        await page.waitForFunction(() => document.querySelector('#workbench-feedback').textContent.includes('已设为桌宠'));
        const pet = await petReady;
        await pet.waitForURL('**/pet/pet.html?**');
        await pet.waitForFunction(src => {
          const video = document.querySelector('#pet-video');
          return video?.readyState >= 2 && video.currentSrc === src && video.currentTime > 0;
        }, action.src);
        petChecks.push({ id, action: action.id });
      }
      if (['lappland', 'lappland_skin_ezdy', 'amiya', 'spangelina', 'spsilverash'].includes(id)) {
        await page.screenshot({ path: path.join(output, `${id}-detail.png`) });
      }
      await page.locator('#back-to-list').click();
      console.log(`PASS: ${id} images, 4 detail previews and 4 desktop pet actions.`);
    }
    assert.equal(images.length, operators.length * 6);
    assert.equal(petChecks.length, operators.length * 4);
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ mappingPassed: true, mappedOperators: mapped.map(op => op.id), loaded, images, petChecks, errors, opaqueVideos }, null, 2));
    console.log('PASS: all mapped operators, playable videos, images, detail and desktop pet action switches; no placeholders or page errors.');
    assert.deepEqual(opaqueVideos, [], 'transparent-background acceptance: source videos still need replacement');
  } finally {
    await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
