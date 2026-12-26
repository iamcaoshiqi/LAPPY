// Run with the same Playwright module as check-pet-menu-playback.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function checkPetFocus() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-pet-focus-'));
  const boot = path.join(profile, 'boot.cjs');
  const main = path.resolve(__dirname, '../src/main.js');
  fs.writeFileSync(boot, `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(main)});`);
  const output = path.resolve(__dirname, '../output/playwright/pet-focus');
  fs.mkdirSync(output, {recursive:true});
  let app;
  try {
    app = await _electron.launch({executablePath: require('electron'), args:[boot]});
    const home = await app.firstWindow();
    const errors = [];
    home.on('pageerror', e => errors.push(e.message));
    home.setDefaultTimeout(6000);
    const manager = await app.browserWindow(home);
    const start = home.locator('#focus-start');
    const status = name => home.waitForFunction(name => focusTimer.status === name, name, {polling:100});
    const total = () => home.evaluate(() => Number(focusTotals[formatDateValue(new Date())]) || 0);
    await start.click();
    assert.equal(app.windows().length, 1, 'starting alone does not summon a pet');
    await home.evaluate(() => {
      focusTimer.deadline -= 600000;
      saveFocus();
      renderFocus();
    });
    const opened = app.waitForEvent('window');
    await home.evaluate(() => window.desktopPet.showPet({operatorId:'clementia',actionId:'relax'}));
    const pet = await opened;
    pet.on('pageerror', e => errors.push(e.message));
    pet.setDefaultTimeout(6000);
    const capsule = pet.locator('#pet-focus');
    const time = pet.locator('.pet-time');
    const toggle = pet.locator('#pet-toggle');
    const end = pet.locator('#pet-end');
    const hover = async () => {
      await time.hover();
      await pet.waitForFunction(() => petFocus.classList.contains('expanded') &&
        getComputedStyle(petEnd).opacity === '1' && !petEnd.getAnimations().length);
    };
    const waitAction = name => pet.waitForFunction(name => currentActionId === name && petVideo.currentTime > 0 && !!focusBounds, name);
    await waitAction('relax');
    await capsule.waitFor();
    const nativeGlass = await capsule.evaluate(el => el.classList.contains('native-glass'));
    assert.equal(await pet.evaluate(() => document.documentElement.dataset.platform), process.platform);
    if (process.platform === 'win32') assert.equal(nativeGlass, false);
    // Exercise Windows styling on cross-build hosts without the AppKit bridge.
    if (!nativeGlass && process.platform !== 'win32') {
      await pet.evaluate(() => { document.documentElement.dataset.platform = 'win32'; });
    }
    if (process.platform === 'darwin' && parseInt(os.release(),10) >= 25 &&
        fs.existsSync(path.resolve(__dirname, '../output/native/pet-glass.node'))) {
      assert.ok(nativeGlass, 'the built macOS glass bridge should load');
    }
    const petWindow = await app.browserWindow(pet);
    if (nativeGlass) {
      await petWindow.evaluate(win => {
        win.webContents.ipc.on('pet:glass', (_, frames) => { win.lastGlass = Array.from(frames); });
      });
    }
    assert.equal(await pet.evaluate(() => petTimer.deadline), await home.evaluate(() => focusTimer.deadline));
    await pet.mouse.move(40,40);
    await pet.waitForFunction(() => !petFocus.classList.contains('expanded') &&
      !petFocus.getAnimations({subtree:true}).length);
    const clip = {x:145,y:40,width:280,height:280};
    const capture = name => pet.screenshot({path:path.join(output,name+'.png'),clip,omitBackground:true});
    await capture('running');
    const compact = await time.boundingBox();
    await hover();
    await capture('hover');
    // Changing nativeTheme can interrupt pointer hover on a transparent window.
    // Keep the row open with keyboard focus while testing all three surfaces.
    await toggle.focus();
    const backgrounds = {};
    for (const appearance of ['light','dark','system']) {
      const {resolvedAppearance} = await home.evaluate(appearance =>
        window.desktopPet.setPreferences({appearance}), appearance);
      const theme = appearance === 'system' ? resolvedAppearance : appearance;
      await pet.waitForFunction(theme => document.documentElement.dataset.appearance === theme, theme);
      const ring = await end.locator('.pet-hold circle').evaluateAll(circles =>
        circles.map(circle => getComputedStyle(circle).stroke));
      assert.deepEqual(ring, ['rgb(241, 247, 255)', 'rgb(255, 255, 255)'],
        `${appearance} should keep the same hold arc and tip colors`);
      const {ink, background} = await pet.evaluate(() => ({
        ink: [getComputedStyle(petClock).color, getComputedStyle(petProgress).stroke,
          getComputedStyle(petToggle.querySelector('.pet-glyph')).fill],
        background: getComputedStyle(petClock.parentElement).backgroundImage
      }));
      for (const color of ink) {
        const [red,green,blue] = color.match(/\d+/g).map(Number);
        assert.equal(red + green + blue < 3 * 128, theme === 'light',
          `${appearance} (${theme}) timer foreground has the wrong contrast: ${color}`);
      }
      if (appearance === 'system') assert.equal(background, backgrounds[theme]);
      else backgrounds[theme] = background;
      // Chromium screenshots exclude AppKit. Check the actual pane bounds below.
      if (!nativeGlass && appearance !== 'system') {
        const {panes, reduced} = await pet.evaluate(() => ({
          reduced: matchMedia('(prefers-reduced-transparency: reduce)').matches,
          panes: [...petFocus.children].map(el => {
            const style = getComputedStyle(el);
            return [style.backgroundColor, style.backdropFilter, style.backgroundImage];
          })
        }));
        assert.equal(panes.length, 3);
        for (const pane of panes) {
          assert.deepEqual(pane, panes[0]);
          assert.notEqual(pane[0], 'rgba(0, 0, 0, 0)');
          assert.equal(pane[1], reduced ? 'none' : 'blur(24px) saturate(1.35)');
          assert.match(pane[2], /linear-gradient/);
        }
        await pet.evaluate(() => { document.body.style.background = 'linear-gradient(90deg, #111 44%, #fff 44%)'; });
        await capture(theme);
        await pet.evaluate(() => { document.body.style.background = ''; });
      }
    }
    if (nativeGlass) {
      assert.deepEqual(backgrounds, {light:'none', dark:'none'}, 'Regular glass needs no CSS gradient');
    } else {
      assert.notEqual(backgrounds.light, backgrounds.dark, 'fallback glass tint should follow the theme');
    }
    await hover();
    await toggle.blur();
    const expanded = await time.boundingBox();
    const pause = await toggle.boundingBox();
    const stop = await end.boundingBox();
    if (nativeGlass) {
      const expected = [expanded,pause,stop].flatMap(b => [b.x,b.y,b.width,b.height,1]);
      assert.deepEqual(await petWindow.evaluate(win => win.lastGlass),expected);
    }
    assert.equal(expanded.width,compact.width);
    assert.equal(expanded.y,compact.y);
    assert.equal(pause.x - expanded.x - expanded.width,7);
    assert.equal(stop.x - pause.x - pause.width,7);
    assert.equal(expanded.x + stop.x + stop.width,2 * compact.x + compact.width);
    for (const button of [pause,stop]) {
      await pet.mouse.move(button.x - 3, button.y + button.height / 2);
      assert.ok(await pet.evaluate(() => !mouseIgnored && petFocus.matches(':hover')));
    }
    assert.ok(await pet.evaluate(() => petFocus.getBoundingClientRect().bottom <= getPetBodyBounds().top - 8));
    await toggle.click();
    await status('paused');
    await pet.waitForFunction(() => petTimer.status === 'paused');
    const frozen = await pet.locator('#pet-clock').textContent();
    assert.equal(await home.locator('#focus-clock').textContent(),frozen);
    await end.focus();
    await pet.keyboard.down('Space');
    await pet.waitForFunction(() => petEnd.classList.contains('holding'));
    await pet.keyboard.press('Escape');
    await pet.keyboard.up('Space');
    assert.equal(await end.evaluate(el => el.classList.contains('holding')),false);
    await pet.mouse.move(40,40);
    await pet.waitForFunction(() => getComputedStyle(petEnd).opacity === '0');
    await capture('paused');
    assert.equal(await pet.evaluate(() => mouseIgnored && !isDragging && currentActionId === 'relax'),true);
    await home.reload();
    await status('paused');
    await start.click();
    await pet.waitForFunction(() => petTimer.status === 'running');
    await pet.waitForFunction(frozen => petClock.textContent !== frozen, frozen);
    await pet.evaluate(() => window.desktopPet.setPetSelection({operatorId:'amiya',actionId:'sit'}));
    await waitAction('sit');
    assert.ok((await capsule.boundingBox()).y > compact.y);
    const anchor = await pet.evaluate(() => focusAnchor());
    await pet.mouse.move(anchor.left+anchor.width/2,anchor.top+anchor.height/2);
    await pet.mouse.down();
    await pet.mouse.move(anchor.left+anchor.width/2+12,anchor.top+anchor.height/2+7);
    await pet.mouse.up();
    await pet.waitForFunction(() => !isDragging && currentActionId === 'sit');
    await manager.evaluate(w => w.close());
    assert.equal(await manager.evaluate(w => w.isVisible()),false);
    await pet.mouse.move(40,40);
    await pet.waitForFunction(() => mouseIgnored && !petFocus.classList.contains('expanded'));
    await hover();
    await toggle.click();
    await status('paused');
    await pet.waitForFunction(() => petTimer.status === 'paused');
    await end.click();
    await end.hover();
    await pet.mouse.down();
    await pet.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.focus-hold-trail')).strokeDashoffset) < 60);
    assert.equal(await pet.locator('.pet-hold').evaluate(el => getComputedStyle(el).opacity),'1');
    await capture('holding');
    assert.equal(await home.evaluate(() => focusTimer.status),'paused');
    await pet.mouse.up();
    assert.equal(await end.evaluate(el => el.classList.contains('holding')),false);
    await pet.mouse.down();
    await pet.evaluate(() => collapsePetFocus());
    assert.equal(await end.evaluate(el => el.classList.contains('holding')),false,'collapse cancels the hold');
    await pet.mouse.up();
    await pet.mouse.move(40,40);
    await hover();
    await end.hover();
    await pet.mouse.down();
    const target = await toggle.boundingBox();
    await pet.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
    await pet.waitForTimeout(1000);
    await pet.mouse.up();
    assert.equal(await home.evaluate(() => focusTimer.status),'paused','sliding off cancels the hold');
    await toggle.click();
    await status('running');
    await pet.waitForFunction(() => petTimer.status === 'running');
    await end.click();
    assert.equal(await home.evaluate(() => focusTimer.status),'running','a short click must not end');
    await pet.mouse.down();
    await pet.waitForFunction(() => petEnd.classList.contains('holding'));
    assert.equal(await pet.evaluate(() => document.querySelector('.focus-hold-trail').getAnimations()[0].effect.getTiming().duration),900);
    await status('ready');
    await pet.mouse.up();
    await capsule.waitFor({state:'hidden'});
    if (nativeGlass) {
      await pet.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const frames = await petWindow.evaluate(win => win.lastGlass);
      assert.ok([2,7,12].every(i => frames[i] === 0), 'all glass panes disappear when the timer ends');
    }
    const credited = await total();
    assert.ok(credited >= 600 && credited < 630);
    assert.equal(await manager.evaluate(w => w.isVisible()),false);
    await manager.evaluate(w => w.show());
    await home.evaluate(() => window.desktopPet.setPetSelection({operatorId:'lappland',actionId:'relax'}));
    await start.click();
    await waitAction('relax');
    await pet.emulateMedia({reducedMotion:'reduce'});
    await hover();
    await end.hover();
    await home.evaluate(() => {focusTimer.deadline = Date.now()+550;saveFocus();renderFocus();});
    await pet.waitForFunction(() => petTimer.remaining() === 1);
    await pet.mouse.down();
    await pet.waitForFunction(() => petEnd.classList.contains('holding'));
    await status('finished');
    await pet.mouse.up();
    assert.equal(await end.evaluate(el => el.classList.contains('holding')),false);
    await pet.getByText('专注完成，休息一下吧').waitFor();
    assert.ok(await end.isHidden());
    await waitAction('interact');
    await capsule.waitFor({state:'hidden'});
    assert.equal(await total(),credited+1500);
    await pet.waitForFunction(() => currentActionId === 'relax' && petVideo.currentTime > 0);
    assert.deepEqual(errors,[]);
    console.log('PASS: light/dark/system themes, centered glass controls, gaps, pause, restore, switch, drag, hidden manager, hold/cancel, reduced motion, natural completion and single credit.');
  } finally {
    if (app) await app.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
}

checkPetFocus().catch(error => { console.error(error); process.exitCode=1; });
