const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function waitForMenu(window, visible) {
  const deadline = Date.now() + 3000;
  do {
    if (await window.evaluate(w => w.isVisible()) === visible) return;
    await delay(16);
  } while (Date.now() < deadline);
  assert.fail(`menu did not become ${visible ? 'visible' : 'hidden'}`);
}

async function checkPlayback() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-pet-menu-'));
  const boot = path.join(profile, 'boot.cjs');
  const main = path.resolve(__dirname, '../src/main.js');
  fs.writeFileSync(boot, `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile, 'profile'))});require(${JSON.stringify(main)});`);
  let app;
  try {
    app = await _electron.launch({ executablePath: require('electron'), args: [boot] });
    const home = await app.firstWindow();
    await home.locator('.home-portrait[data-operator-id="lappland_skin_ezdy"]').click();
    const petOpened = app.waitForEvent('window');
    await home.locator('#home-show-pet').click();
    const pet = await petOpened;
    const video = pet.locator('#pet-video');
    await pet.waitForFunction(() => document.querySelector('#pet-video')?.currentTime > 0);
    await video.evaluate(v => {
      window.videoRestarts = 0;
      v.addEventListener('emptied', () => window.videoRestarts++);
    });
    await app.evaluate(({ ipcMain }) => {
      global.dragEnds = 0;
      ipcMain.on('pet:drag-end', () => global.dragEnds++);
    });
    const point = await pet.evaluate(() => {
      const bounds = getPetBodyBounds();
      return { x: bounds.left + bounds.width / 2, y: Math.max(1, bounds.top + bounds.height / 2) };
    });
    const rightClick = () => pet.mouse.click(point.x, point.y, { button: 'right' });
    const menuOpened = app.waitForEvent('window');
    await rightClick();
    const menu = await menuOpened;
    const menuWindow = await app.browserWindow(menu);
    await waitForMenu(menuWindow, true);
    await menu.locator('.pet-action.active').waitFor();
    for (let i = 0; i < 3; i++) {
      await pet.evaluate(() => window.desktopPet.hidePetMenu());
      await waitForMenu(menuWindow, false);
      await rightClick();
      await waitForMenu(menuWindow, true);
    }
    await video.evaluate(v => v.requestVideoFrameCallback(() => { window.presentedAfterMenu = true; }));
    await pet.waitForFunction(() => window.presentedAfterMenu);
    const effects = {
      videoRestarts: await pet.evaluate(() => window.videoRestarts),
      dragEnds: await app.evaluate(() => global.dragEnds)
    };
    assert.deepEqual(effects, { videoRestarts: 0, dragEnds: 0 }, 'four right-clicks should only open the menu');

    const waitForAction = label => pet.waitForFunction(label => {
      const v = document.querySelector('#pet-video');
      return v.currentSrc.includes('-' + label + '-') && v.currentTime > 0 && v.readyState >= 2;
    }, label);
    await menu.locator('.pet-action').filter({ hasText: '坐下' }).click();
    await waitForAction('Sit');
    await menu.locator('.pet-action').filter({ hasText: '互动' }).click();
    await waitForAction('Interact');
    await waitForAction('Relax');
    const restartsAfterInteraction = await pet.evaluate(() => window.videoRestarts);
    await pet.evaluate(() => window.desktopPet.hidePetMenu());
    await waitForMenu(menuWindow, false);
    await rightClick();
    await waitForMenu(menuWindow, true);
    await menu.waitForFunction(() => document.querySelector('.pet-action.active')?.textContent.includes('休闲'));
    assert.equal(await pet.evaluate(() => window.videoRestarts), restartsAfterInteraction, 'reopening must preserve idle after a one-shot interaction');

    await pet.mouse.move(point.x, point.y);
    await pet.mouse.down();
    await pet.mouse.move(point.x + 12, point.y + 6);
    await pet.mouse.up();
    assert.equal(await app.evaluate(() => global.dragEnds), 1, 'releasing a real drag still ends it');
    console.log('PASS: four menu openings, uninterrupted pet video, explicit action changes, idle after interaction, and left-button drag.');
  } finally {
    if (app) await app.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

checkPlayback().catch(error => { console.error(error); process.exitCode = 1; });
