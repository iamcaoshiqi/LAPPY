const {_electron} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {managerContentZoom} = require('../src/windows-window');

async function checkArtwork(page) {
  await page.waitForFunction(() => document.querySelector('.home-art img')?.naturalWidth > 0);
  const result = await page.evaluate(async () => {
    const art = document.querySelector('.home-art');
    const first = art.querySelector('img');
    const before = [first.src, first.style.cssText];
    const click = index => document.querySelectorAll('.home-portrait')[index].click();
    click(1);
    // In the same task the new bitmap cannot have finished decoding yet.
    const during = [art.querySelector('img').src, art.querySelector('img').style.cssText];
    click(2);
    click(0);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {before, during, after: art.querySelector('img').src};
  });
  assert.deepEqual(result.during, result.before, 'keep the displayed bitmap and its frame together during a cold switch');
  assert.equal(result.after, result.before[0], 'returning to the first slot cancels intermediate artwork');
  // Force one older decode to finish after the user's latest selection.
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    const delayed = operators.find(op => op.id === document.querySelectorAll('.home-portrait')[1].dataset.operatorId);
    const gate = new Promise(resolve => { window.releaseOldArtwork = resolve; });
    HTMLImageElement.prototype.decode = function () {
      const decoded = decode.call(this);
      if (this.src !== delayed.artworkSrc) return decoded;
      HTMLImageElement.prototype.decode = decode;
      window.oldArtworkDecoded = Promise.all([decoded, gate]);
      return window.oldArtworkDecoded;
    };
    document.querySelectorAll('.home-portrait')[1].click();
    document.querySelectorAll('.home-portrait')[2].click();
  });
  await page.waitForFunction(() => document.querySelector('.home-art img')?.currentSrc === homeOperator().artworkSrc);
  await page.evaluate(async () => {
    window.releaseOldArtwork();
    await window.oldArtworkDecoded;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.ok(await page.evaluate(() => document.querySelector('.home-art img').currentSrc === homeOperator().artworkSrc),
    'a late decode must never restore an older operator');
  for (const slot of [3, 1, 2, 0]) {
    await page.locator('.home-portrait').nth(slot).click();
    await page.waitForFunction(() => {
      const image = document.querySelector('.home-art img');
      return image?.naturalWidth > 0 && image.currentSrc === homeOperator().artworkSrc;
    });
  }
}

async function checkAvatarColumns(page) {
  await page.locator('#home-browse').click();
  try {
    const drift = await page.evaluate(() => {
      const picker = document.querySelector('#home-picker');
      const centers = () => [...picker.querySelectorAll('.home-picker-choice img')].slice(0, 4).map(img => {
        const {left, width} = img.getBoundingClientRect();
        return left + width / 2;
      });
      const animation = picker.getAnimations()[0];
      if (animation) { animation.pause(); animation.currentTime = 0; }
      const start = centers();
      if (animation) animation.finish();
      return centers().map((x, i) => Math.abs(x - start[i]));
    });
    console.log('Picker column movement (CSS px)', drift);
    assert.ok(drift.every(px => px < 0.5), 'avatars must stay in their columns throughout opening');
    const first = page.locator('.home-picker-choice img').first();
    const center = () => first.evaluate(img => {
      const box = img.getBoundingClientRect();
      return box.left + box.width / 2;
    });
    const allResults = await center();
    await page.locator('#home-picker-search').fill('ulpianus');
    assert.equal(await page.locator('.home-picker-choice').count(), 1);
    assert.ok(Math.abs(await center() - allResults) < 0.5, 'filtering away the scrollbar must preserve column centers');
  } finally { await page.keyboard.press('Escape'); }
}

async function checkFocusSpacing(app, page) {
  // The horizontal playhead appears only when the timer is explicitly expanded.
  await page.locator('#focus-start').click();
  await page.locator('#focus-start').click();
  await page.locator('#focus-expand').click();
  await page.waitForFunction(()=>!document.querySelector('#focus-clock').getAnimations().length);
  const gaps = [];
  for (const [width, height] of [[1004,543], [784,556], [1020,708], [1470,990]]) {
    await app.evaluate(({BrowserWindow}, {width,height,zoom}) => {
      const win = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Lappy');
      win.setMinimumSize(400,300);
      win.setContentSize(width,height);
      win.webContents.setZoomFactor(zoom);
    }, {width,height,zoom:managerContentZoom(width,height)});
    gaps.push(await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const pointer = document.querySelector('#focus-timeline .focus-playhead');
      const top = pointer.getBoundingClientRect().top + parseFloat(getComputedStyle(pointer, '::before').top);
      return top - document.querySelector('#focus-clock').getBoundingClientRect().bottom;
    }));
  }
  await page.evaluate(() => { focusTimer.end(); changeFocusLayout('end'); renderFocus(); });
  console.log('Clock to pointer tip (CSS px)', gaps);
  assert.ok(gaps.every(gap => gap >= 6), 'leave clear space above the triangle in expanded mode');
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, 'resizing must preserve the clock-to-ruler gap');
}

async function waitForMenuVisibility(app, visible) {
  const deadline = performance.now() + 3000;
  do {
    const actual = await app.evaluate(({BrowserWindow}) =>
      BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Desktop Pet Menu')?.isVisible());
    if (actual === visible) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  } while (performance.now() < deadline);
  assert.fail(`native menu visibility did not become ${visible}`);
}

async function checkMenu(app, page) {
  // CDP sends the renderer's mouse event. Drive native activation separately,
  // as Windows does when a right-button press lands in the pet's HWND.
  const focusWindow = title => app.evaluate(({BrowserWindow}, title) => {
    const win = BrowserWindow.getAllWindows().find(w => w.getTitle() === title);
    win.focus();
  }, title);
  await app.evaluate(({app}) => {
    global.petMenuTransitions = [];

    function observeMenu(_event, menu) {
      const sampleMenu = async () => {
        const frames = [];
        for (let i = 0; i < 4; i++) {
          // This strip crosses from the panel background into the selected first row.
          const image = await menu.capturePage({x:10,y:36,width:195,height:2}, {stayHidden:true});
          const bytes = image.toBitmap();
          const panel = bytes.subarray(0,4);
          const action = bytes.subarray(-4);
          frames.push(menu.isVisible() && panel[3] === 255 && action[3] === 255 && !panel.equals(action));
          if (i < 3) await new Promise(resolve => setTimeout(resolve,16));
        }
        return frames;
      };
      for (const name of ['show','showInactive','hide']) {
        const native = menu[name].bind(menu);
        menu[name] = (...args) => {
          if (!menu.webContents.getURL().endsWith('/pet-menu/menu.html')) return native(...args);
          global.samplePetMenu = sampleMenu;
          const before = menu.isVisible();
          const result = native(...args);
          if (before !== menu.isVisible()) {
            global.petMenuTransitions.push(name === 'hide' ? 'hide' : 'show');
            if (name !== 'hide') global.openingFrames = global.samplePetMenu();
          }
          return result;
        };
      }
    }
    app.on('browser-window-created', observeMenu);
  });
  const petOpened = app.waitForEvent('window');
  await page.locator('#home-show-pet').click();
  const pet = await petOpened;
  await pet.waitForFunction(() => document.querySelector('#pet-video')?.currentTime > 0);
  await pet.evaluate(() => {
    window.videoRestarts = 0;
    document.querySelector('#pet-video').addEventListener('emptied', () => window.videoRestarts++);
  });
  const takeTransitions = () => app.evaluate(() => global.petMenuTransitions.splice(0));
  let preparedMenuId;
  if (process.platform === 'win32') {
    await waitForMenuVisibility(app, false);
    const info = await app.evaluate(({BrowserWindow}) => {
      const menu = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Desktop Pet Menu');
      return {id:menu.id, color:menu.getBackgroundColor(), owner:menu.getParentWindow()?.getTitle()};
    });
    assert.ok(['#fcf9f5','#252525'].includes(info.color.toLowerCase()), 'native surface matches the card theme');
    assert.equal(info.owner, 'Desktop Pet');
    preparedMenuId = info.id;
  }
  const openMenu = async () => {
    const point = await pet.evaluate(() => {
      const b = getPetBodyBounds();
      return {x:b.left + b.width / 2, y:Math.max(1, b.top + b.height / 2)};
    });
    await pet.mouse.click(point.x, point.y, {button:'right'});
    await waitForMenuVisibility(app, true);
  };
  await openMenu();
  const menu = app.windows().find(p => p.url().endsWith('/pet-menu/menu.html'));
  assert.ok(menu, 'the card document is loaded at reveal');
  await menu.waitForSelector('.pet-action.active');
  const firstOpen = await takeTransitions();
  assert.deepEqual(firstOpen, ['show'], 'first right-click must show the menu exactly once');

  const checkFrames = async label => {
    const frames = await app.evaluate(() => global.openingFrames);
    assert.deepEqual(frames, [true,true,true,true], label);
  };
  await checkFrames('the panel and selected action must be painted from the first show');
  if (process.platform === 'win32') {
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Desktop Pet Menu').id),
      preparedMenuId, 'first right-click reuses the prepared card');
  }

  for (let i = 0; i < 3; i++) {
    await focusWindow('Desktop Pet Menu');
    await app.evaluate(() => { global.openingFrames = global.samplePetMenu(); });
    await focusWindow('Desktop Pet');
    await openMenu();
    const repeat = await takeTransitions();
    assert.deepEqual(repeat, [], 'right-clicking again must keep the menu visible, observed ' + JSON.stringify(repeat));
    await checkFrames('menu lost a painted frame on repeated right-click');
  }
  for (const appearance of ['light','dark']) {
    await focusWindow('Lappy');
    await waitForMenuVisibility(app, false);
    await page.evaluate(theme => window.desktopPet.setPreferences({appearance:theme}), appearance);
    await menu.waitForFunction(theme => document.documentElement.dataset.appearance === theme, appearance);
    if (process.platform === 'win32') {
      const color = await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Desktop Pet Menu').getBackgroundColor());
      assert.equal(color.toLowerCase(), appearance === 'light' ? '#fcf9f5' : '#252525');
    }
    await focusWindow('Desktop Pet');
    await openMenu();
    assert.deepEqual(await takeTransitions(), ['hide','show'], 'one dismissal and one reopening');
    await checkFrames('reopened menu must stay painted');
  }
  if (process.platform === 'win32') {
    await focusWindow('Desktop Pet');
    const pressPetKey = keyCode => app.evaluate(({BrowserWindow}, keyCode) => {
      const {webContents} = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Desktop Pet');
      webContents.sendInputEvent({type:'keyDown',keyCode});
      webContents.sendInputEvent({type:'keyUp',keyCode});
    }, keyCode);
    await pressPetKey('Escape');
    await waitForMenuVisibility(app, false);
    await openMenu();
    await pressPetKey('Tab');
    await menu.waitForFunction(() => document.activeElement.matches('button,input'));
  }
  const toggle = menu.locator('#always-on-top-toggle');
  const before = await toggle.isChecked();
  await toggle.click();
  await menu.waitForFunction(async previous => (await window.desktopPet.getPreferences()).petAlwaysOnTop !== previous, before);
  await menu.locator('.pet-action.active').click({trial:true});
  assert.equal(await pet.evaluate(() => window.videoRestarts), 0, 'opening the menu must not reload the current video');
  await menu.locator('.pet-action').filter({hasText:'坐下'}).click();
  await pet.waitForFunction(() => document.querySelector('#pet-video').currentSrc.includes('Sit'));
  await menu.locator('#open-manager').click();
  await waitForMenuVisibility(app, false);
  await page.waitForSelector('#operator-detail-page:visible');
}

(async () => {
  const root = path.resolve(__dirname, '..');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-feedback-'));
  const boot = path.join(profile, 'boot.cjs');
  fs.writeFileSync(boot, `const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(path.join(root,'src/main.js'))});`);
  let app;
  try {
    app = await _electron.launch({executablePath:require('electron'), args:[boot]});
    const page = await app.firstWindow();
    await page.waitForSelector('.home-portrait');
    // Exercise Windows renderer styling on the cross-build host as well.
    if (process.platform !== 'win32') await page.evaluate(() => document.documentElement.dataset.platform = 'win32');
    const failures = [];
    for (const [name, run] of [
      ['artwork', () => checkArtwork(page)], ['avatars', () => checkAvatarColumns(page)],
      ['clock', () => checkFocusSpacing(app,page)], ['menu', () => checkMenu(app,page)]
    ]) {
      if (process.argv.includes('--menu-only') && name !== 'menu') continue;
      try { await run(); console.log('PASS', name); }
      catch (error) { failures.push(name + ': ' + error.message); }
    }
    assert.deepEqual(failures, []);
  } finally {
    if (app) await app.close();
    fs.rmSync(profile, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
