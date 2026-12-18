const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-focus-check-'));
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root, 'output/playwright/focus-timeline');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(profile, 'boot.cjs'), `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile, 'profile'))});require(${JSON.stringify(path.join(root, 'src/main.js'))});`);

async function checkCompactControls(page) {
  const start = page.locator('#focus-start');
  const expand = page.locator('#focus-expand');
  const status = () => page.evaluate(()=>focusTimer.status);
  const idle = await start.boundingBox();
  const icon = start.locator('.focus-control-icon');
  assert.ok((await icon.boundingBox()).width >= 18,'play glyph is visible');
  const press = async () => {
    await start.hover();
    await page.mouse.down();
  };
  const light = start.locator('.focus-hold-light');
  const readArc = () => light.evaluate(svg => {
    const offset = part => parseFloat(getComputedStyle(svg.querySelector(part)).strokeDashoffset);
    return {opacity:Number(getComputedStyle(svg).opacity), trail:100-offset('.focus-hold-trail'), tip:-offset('.focus-hold-tip')};
  });
  await start.click();
  const travel = await page.evaluate(async () => {
    const samples = [];
    while (focusCard.classList.contains('splitting')) {
      const rect = expandFocus.getBoundingClientRect();
      samples.push(rect.left + rect.width / 2);
      await new Promise(requestAnimationFrame);
    }
    return samples;
  });
  const final = await expand.boundingBox();
  assert.ok(Math.min(...travel) < final.x + final.width / 2 - 2,'expand button springs past its resting position');
  console.log('Split frames:',travel.length,'overshoot:',(final.x+final.width/2-Math.min(...travel)).toFixed(1),'px');
  assert.equal((await expand.boundingBox()).width,idle.width);
  assert.deepEqual(await start.boundingBox(),idle);
  assert.ok((await icon.boundingBox()).height >= 18,'pause glyph is visible');
  assert.ok(await page.locator('#focus-end').isHidden());
  await page.screenshot({path:path.join(output,'running.png')});
  assert.equal((await readArc()).opacity,0);
  await press();
  await page.waitForTimeout(220);
  const early = await readArc();
  await page.waitForTimeout(170);
  const mid = await readArc();
  await page.mouse.up();
  assert.ok(early.trail > 0 && mid.trail > early.trail && mid.trail < 100,'light arc advances continuously');
  assert.ok(mid.opacity===1 && Math.abs(mid.tip-mid.trail)<1,'glowing tip tracks the arc');
  assert.equal((await readArc()).opacity,0,'cancel clears the light');
  assert.equal(await status(),'running','release during end feedback cancels the hold');
  await press();
  await page.mouse.move(idle.x-40,idle.y);
  await page.waitForTimeout(950);
  await page.mouse.up();
  assert.equal(await status(),'running','leaving the button cancels the hold');
  await start.click();
  assert.equal(await status(),'paused');
  await press();
  await page.waitForFunction(()=>focusTimer.status==='ready',null,{timeout:2000});
  await page.mouse.up();
  assert.equal(await status(),'ready','releasing a completed hold must not restart the timer');
  assert.ok(await expand.isHidden());

  await start.click();
  await page.evaluate(()=>{ focusTimer.deadline -= 60000; });
  const credited = () => page.evaluate(()=>Number(focusTotals[formatDateValue(new Date())]) || 0);
  const previous = await credited();
  await press();
  await page.waitForTimeout(530);
  await page.screenshot({path:path.join(output,'holding.png')});
  await page.waitForFunction(()=>focusTimer.status==='ready',null,{timeout:2000});
  await page.mouse.up();
  assert.equal(await status(),'ready');
  assert.ok((await credited()) - previous >= 60 && (await credited()) - previous < 65,'one elapsed interval credited');

  await page.emulateMedia({reducedMotion:'reduce'});
  await start.click();
  await expand.click();
  assert.equal(await page.evaluate(()=>focusClock.getAnimations().length),0);
  await expand.click();
  await press();
  await page.evaluate(()=>{ focusTimer.deadline=Date.now()-1; renderFocus(); });
  await page.mouse.up();
  assert.equal(await status(),'finished','natural completion wins during a hold');
  await page.emulateMedia({reducedMotion:'no-preference'});
}

async function checkArtworkDuringTravel(page) {
  await page.waitForFunction(()=>!document.querySelector('.app-shell').getAnimations().length);
  const frames = await page.evaluate(async () => {
    const read = () => {
      const r = document.querySelector('.home-art img').getBoundingClientRect();
      const clock = focusClock.getBoundingClientRect();
      return {art:[r.left,r.top,r.width,r.height],x:clock.left+clock.width/2};
    };
    const frames = [read()];
    for (let i=0;i<2;i++) {
      expandFocus.click();
      do {
        await new Promise(requestAnimationFrame);
        frames.push(read());
      } while (focusClock.getAnimations().some(a=>a.playState==='running'));
    }
    return frames;
  });
  const [first] = frames;
  for (const frame of frames) assert.deepEqual(frame.art,first.art,'artwork moved during travel');
  const left = Math.min(...frames.map(frame=>frame.x));
  assert.ok(frames.some(frame=>frame.x>left+10 && frame.x<first.x-10),'clock moves through intermediate positions');
  assert.equal(frames.at(-1).x,first.x);
  console.log('Stable artwork across',frames.length,'frames',first.art);
}

async function checkClockSpacing(app, page) {
  const win = await app.browserWindow(page);
  const initial = await win.evaluate(w => w.getContentSize());
  const measure = () => page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const pointer = document.querySelector('#focus-timeline .focus-playhead');
    const tip = pointer.getBoundingClientRect().top + parseFloat(getComputedStyle(pointer, '::before').top);
    const gap = tip - document.querySelector('#focus-clock').getBoundingClientRect().bottom;
    return { width: innerWidth, height: innerHeight, gap };
  });
  const samples = [await measure()];
  for (const size of [[1280, 900], [1280, 901]]) {
    await win.evaluate((w, size) => w.setContentSize(...size), size);
    samples.push(await measure());
  }
  await win.evaluate(w => w.maximize());
  samples.push(await measure());
  await win.evaluate(w => w.unmaximize());
  await win.evaluate((w, size) => w.setContentSize(...size), initial);
  const gaps = samples.map(sample => sample.gap);
  assert.ok(Math.min(...gaps) >= 8 && Math.max(...gaps) - Math.min(...gaps) <= 1,
    `clearance from the clock to the ruler tip across window sizes: ${JSON.stringify(samples)}`);
  console.log('Clock to ruler tip (CSS px)', samples);
}

(async () => {
  let app;
  try {
    app = await _electron.launch({ executablePath: require('electron'), args: [path.join(profile, 'boot.cjs')], colorScheme: null });
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.waitForSelector('.home-portrait',{state:'attached'});
    await page.evaluate(() => document.fonts.ready);
    const state = () => page.evaluate(() => ({
      status: focusTimer.status, remaining: focusTimer.remaining(), frame: homeFocusTimeline.frame,
      clock: document.querySelector('#focus-clock').textContent,
      label: document.querySelector('#focus-start').getAttribute('aria-label'),
      total: Number(focusTotals[formatDateValue(new Date())]) || 0
    }));
    const home = () => page.locator('.nav-item[data-view=home]').click();
    assert.equal((await state()).clock, '25:00');
    const unchangedStatusMutations = await page.evaluate(async () => {
      let mutations = 0;
      const observer = new MutationObserver(records => { mutations += records.length; });
      observer.observe(document.querySelector('#focus-status'), {childList:true,subtree:true,characterData:true});
      renderFocus(); renderFocus();
      await Promise.resolve();
      observer.disconnect();
      return mutations;
    });
    assert.equal(unchangedStatusMutations, 0, 'unchanged timer status does not repeatedly announce through the live region');
    assert.equal(await page.locator('.home-focus-card .focus-ring').count(), 0);
    const slider = page.locator('#home-duration');
    assert.ok(await slider.isVisible());
    assert.ok(await page.locator('#focus-timeline').isHidden());
    await slider.press('Home');
    assert.equal((await state()).clock, '15:00');
    await slider.press('End');
    assert.equal((await state()).clock, '60:00');
    await slider.press('ArrowDown');
    assert.equal((await state()).clock, '55:00');
    const scale = await page.locator('.focus-scale').boundingBox();
    const x = scale.x + scale.width / 2;
    await page.evaluate(() => { focusTimer = new FocusTimer(5400); renderFocus(); });
    assert.equal((await state()).clock,'90:00');
    assert.ok(await page.locator('.focus-scale-hand').isHidden());
    await page.mouse.click(x, scale.y);
    assert.equal((await state()).clock,'60:00');
    assert.ok(await page.locator('.focus-scale-hand').isVisible());
    await page.mouse.move(x, scale.y + scale.height / 9);
    await page.mouse.down();
    await page.mouse.move(x, scale.y + scale.height / 3, {steps:8});
    assert.equal((await state()).clock,'45:00');
    await page.mouse.up();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('desktop-lappland:focus')).timer.duration),2700);
    const nav = page.locator('.nav-item[data-view=focus]');
    for (const link of [nav,page.locator('#focus-settings')]) {
      await link.click();
      assert.equal(await nav.getAttribute('aria-current'),'page');
      assert.equal(await page.locator('#focus-page-clock').textContent(),'45');
      await page.locator('#focus-back').click();
    }
    await page.mouse.click(x, scale.y + scale.height * 7 / 9);
    assert.equal((await state()).clock,'25:00');
    const stalePause = await page.evaluate(()=>{
      const previous = focusTimer;
      const previousTotals = focusTotals;
      focusTimer = new FocusTimer(60);
      focusTimer.start();
      renderFocus();
      focusTimer.deadline = Date.now() - 1;
      document.querySelector('#focus-start').click();
      const status = focusTimer.status;
      focusTimer = previous;
      focusTotals = previousTotals;
      changeFocusLayout('finish');
      saveFocus();
      renderFocus();
      return status;
    });
    assert.equal(stalePause,'finished','pause just after wake should not start another session');
    await page.locator('#focus-start').focus();
    await page.keyboard.press('Enter');
    assert.equal((await state()).status, 'running');
    assert.equal((await state()).label, '暂停专注');
    const layout = () => page.locator('#home-view').getAttribute('data-focus-layout');
    assert.equal(await layout(),'compact');
    assert.ok(await page.locator('#focus-end').isHidden());
    await page.locator('#focus-expand').press('Enter');
    await page.locator('#focus-start').focus();
    assert.equal(await layout(),'expanded');
    await page.waitForFunction(() => focusTimer.remaining() < 1500);
    const movingTick = await page.locator('#focus-timeline .focus-tick[data-seconds="300"]').getAttribute('style');
    await page.waitForTimeout(160);
    assert.notEqual(await page.locator('#focus-timeline .focus-tick[data-seconds="300"]').getAttribute('style'), movingTick, 'ticks move between clock seconds');
    await page.keyboard.press('Space');
    const paused = await state();
    assert.equal(paused.status, 'paused');
    await checkClockSpacing(app, page);
    assert.equal(paused.frame, 0);
    const frozenTick = await page.locator('#focus-timeline .focus-tick[data-seconds="300"]').getAttribute('style');
    await page.waitForTimeout(180);
    assert.equal(await page.locator('#focus-timeline .focus-tick[data-seconds="300"]').getAttribute('style'), frozenTick);
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    assert.equal((await state()).status, 'paused');
    assert.equal((await state()).remaining, paused.remaining);
    assert.equal(await layout(),'compact');
    assert.ok(await slider.isDisabled());
    await page.locator('#focus-start').click();
    assert.equal((await state()).frame,0,'hidden horizontal ruler should not animate');
    assert.equal(await layout(),'compact');
    const deadline = await page.evaluate(()=>focusTimer.deadline);
    await page.locator('#focus-settings').click();
    await page.locator('#focus-back').click();
    assert.equal(await page.evaluate(()=>focusTimer.deadline),deadline);
    await page.locator('#focus-expand').click();
    await page.waitForFunction(() => homeFocusTimeline.frame !== 0);
    await page.locator('.nav-item[data-view=settings]').click();
    await page.waitForFunction(() => homeFocusTimeline.frame === 0);
    await home();
    await page.waitForFunction(() => homeFocusTimeline.frame !== 0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => homeFocusTimeline.frame === 0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => homeFocusTimeline.frame !== 0);
    await page.locator('#focus-start').click();
    const elapsed = 1500 - (await state()).remaining;
    await page.locator('#focus-end').click();
    await page.locator('#focus-end-dialog button[value=cancel]').click();
    assert.equal((await state()).status, 'paused');
    await page.locator('#focus-end').click();
    await page.locator('#focus-end-handle').press('End');
    await page.locator('#focus-end-handle').press('Enter');
    await page.waitForFunction(() => focusTimer.status === 'ready');
    assert.equal((await state()).status, 'ready');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'focus-start');
    assert.equal((await state()).total, elapsed);
    await page.evaluate(() => {
      focusTimer = new FocusTimer(60, { duration: 60, seconds: 1, status: 'running', deadline: Date.now() + 450 });
      saveFocus(); renderFocus();
    });
    await page.evaluate(()=>openFocusEndDialog());
    await page.waitForFunction(() => focusTimer.status === 'finished');
    assert.equal(await page.locator('#focus-end-dialog').isVisible(),false);
    assert.equal((await state()).total, elapsed + 60);
    await page.evaluate(() => { renderFocus(); renderFocus(); });
    assert.equal((await state()).total, elapsed + 60, 'completion only credited once');
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    assert.equal((await state()).status, 'finished');
    assert.equal((await state()).total, elapsed + 60);
    await page.locator('#focus-start').click();
    assert.equal((await state()).status, 'running');
    await page.locator('#focus-start').click();
    await page.locator('#focus-settings').click();
    assert.ok(await page.locator('#focus-view').isVisible());
    assert.equal(await page.locator('#focus-page-start').getAttribute('aria-label'), '继续专注');
    await page.locator('#focus-page-start').click();
    assert.equal(await page.locator('#focus-page-status').textContent(), '专注中');
    await page.locator('#focus-page-end').click();
    await page.locator('#focus-end-handle').press('End');
    await page.locator('#focus-end-handle').press('Enter');
    await page.waitForFunction(() => focusTimer.status === 'ready');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'focus-page-start');
    await page.locator('#focus-duration-presets [data-minutes="30"]').click();
    await page.locator('#focus-goal').click();
    await page.locator('#focus-goal-menu [data-hours="4"]').click();
    await page.locator('#focus-back').click();
    assert.equal((await state()).clock, '30:00');
    assert.equal(await page.locator('#home-focus-goal').textContent(), '4');
    await page.evaluate(()=>changeFocusLayout('expand'));
    assert.equal(await page.locator('#focus-timeline .focus-tick[data-seconds="0"] .focus-tick-label').textContent(), '00');
    await page.evaluate(() => { focusTimer = new FocusTimer(60); renderFocus(); });
    assert.equal(await page.locator('#focus-timeline .focus-tick[data-seconds="0"] .focus-tick-label').textContent(), '0:00');
    assert.equal(await page.locator('#focus-timeline .focus-tick[data-seconds="30"] .focus-tick-label').textContent(), '0:30');
    await page.evaluate(() => {
      localStorage.setItem('desktop-lappland:home-operator', 'clementia');
      localStorage.setItem('desktop-lappland:home-quick-choices', JSON.stringify({slots:['shu','ulpianus','angelina','clementia'],activeSlot:3}));
    });
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    await page.evaluate(() => {
      const now = Date.now();
      Date.now = () => now;
      focusTimer = new FocusTimer(1500, { duration: 1500, seconds: 1044, status: 'running', deadline: now + 1044000 });
      focusTotals = { [formatDateValue(new Date())]: 1800 };
      focusGoal = 3;
      renderFocus();
    });
    await page.evaluate(()=>changeFocusLayout('expand'));
    const before = await page.evaluate(()=>focusTimer.deadline);
    const checkCenter = async name => {
      await page.waitForTimeout(620);
      const [clock,needle] = await page.evaluate(()=>['#focus-clock','#focus-timeline .focus-playhead'].map(selector=>{
        const rect=document.querySelector(selector).getBoundingClientRect();
        return rect.left+rect.width/2;
      }));
      assert.ok(Math.abs(clock-needle)<1);
      if (name==='immersive') assert.ok(Math.abs(clock-(await page.evaluate(()=>innerWidth/2)))<1);
      await page.screenshot({path:path.join(output,name+'.png')});
    };
    await checkCenter('expanded');
    // Seek the actual CSS transitions so the check does not depend on frame timing.
    const checkTravel = async (button, reduced = false) => {
      const sample = await page.evaluate(button => {
        const read = () => ['#focus-clock','#focus-timeline .focus-playhead','.home-art img'].map(selector => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { center: r.left + r.width / 2, height: r.height };
        });
        const start = read();
        document.querySelector(button).click();
        const transitions = document.getAnimations().filter(a => a instanceof CSSTransition);
        for (const a of transitions) a.currentTime = a.effect.getTiming().duration * .35;
        const mid = read();
        for (const a of transitions) a.finish();
        return {start, mid, end:read(), count:transitions.length};
      }, button);
      if (reduced) return assert.equal(sample.count, 0);
      const {start, mid, end} = sample;
      const between = (value, a, b) => value > Math.min(a,b) && value < Math.max(a,b);
      assert.ok(between(mid[0].height,start[0].height,end[0].height), 'clock scales continuously');
      assert.ok(between(mid[0].center,start[0].center,end[0].center), 'clock moves continuously');
      assert.ok(Math.abs(mid[0].center-mid[1].center)<1, 'clock stays aligned with the needle');
      assert.ok(between(mid[2].center,start[2].center,end[2].center), 'artwork follows the layout');
    };
    await checkTravel('#focus-immerse');
    await checkTravel('#focus-exit');
    await page.emulateMedia({reducedMotion:'reduce'});
    await checkTravel('#focus-immerse', true);
    await checkTravel('#focus-exit', true);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('#focus-immerse').click();
    await checkCenter('immersive');
    assert.equal(await layout(),'immersive');
    await page.locator('#focus-end').click();
    await page.keyboard.press('Escape');
    assert.equal(await layout(),'immersive');
    await page.keyboard.press('Escape');
    assert.equal(await layout(),'expanded');
    await page.locator('#focus-expand').click();
    assert.equal(await layout(),'compact');
    assert.equal(await page.evaluate(()=>focusTimer.deadline), before);
    await page.waitForTimeout(620);
    for (const [width, height] of [[1020,708], [1280,820], [1487,1018]]) {
      await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), [width,height]);
      for (const theme of ['dark','light']) {
        await selectTheme(page, theme);
        await page.waitForTimeout(180);
        const bounds = await page.evaluate(() => {
          const rect = selector => {
            const r = document.querySelector(selector).getBoundingClientRect();
            return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};
          };
          return {card:rect('.home-focus-card'),quick:rect('.home-dock'),button:rect('#focus-start'),expand:rect('#focus-expand'),daily:rect('.focus-daily'),pet:rect('#home-show-pet'),overflow:document.documentElement.scrollWidth>innerWidth};
        });
        assert.equal(bounds.overflow, false);
        assert.ok(bounds.daily.right + 8 < bounds.expand.left && bounds.expand.right < bounds.button.left, `${width}/${theme}: controls and daily summary fit`);
        assert.equal(bounds.expand.width, bounds.button.width);
        assert.equal(bounds.expand.height, bounds.button.height);
        assert.ok(bounds.pet.bottom <= bounds.card.top, `${width}/${theme}: local and global controls separated`);
        assert.ok(Math.abs(bounds.button.right-bounds.card.right)<=1);
        assert.ok(Math.abs(bounds.quick.bottom-bounds.card.bottom)<=1, 'dock and timer bottoms align');
        assert.equal((await state()).clock, '17:24');
        if (theme==='dark') await checkArtworkDuringTravel(page);
        await page.evaluate(() => getSelection()?.removeAllRanges());
        await page.screenshot({path:path.join(output,`home-${width}-${theme}.png`)});
        await page.locator('.home-focus-card').screenshot({path:path.join(output,`card-${width}-${theme}.png`)});
        if (width===1280) fs.writeFileSync(path.join(output,`bounds-${theme}.json`),JSON.stringify(bounds,null,2));
      }
    }
    // Compare the agreed idle layout with the collapsed sidebar and hidden Dock.
    await page.evaluate(() => {
      localStorage.setItem(homeOperatorKey, 'amiya_skin_hydz');
      localStorage.setItem(homeQuickChoicesKey, JSON.stringify({slots:['shu','ulpianus','angelina','amiya_skin_hydz'],activeSlot:3}));
      localStorage.setItem(dockPreference,'true');
      localStorage.setItem('desktop-lappland:sidebar-collapsed','true');
      focusTimer = new FocusTimer(2700);
      focusTotals = {};
      focusGoal = 4;
      saveFocus();
    });
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('.home-art img')?.naturalWidth && homeOperatorId==='amiya_skin_hydz');
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1346,762));
    await selectTheme(page, 'dark');
    await page.mouse.move(450,150);
    await page.waitForTimeout(650);
    const opacity = () => page.locator('.focus-scale-marks').evaluate(el=>Number(getComputedStyle(el).opacity));
    assert.ok(await opacity() < 1);
    await page.screenshot({path:path.join(output,'compact.png')});
    await slider.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.focus-scale-marks')).opacity==='1');
    await page.screenshot({path:path.join(output,'compact-hover.png')});
    await checkCompactControls(page);
    await nav.click();
    assert.ok(await page.locator('#focus-page-title').isVisible());
    assert.deepEqual(errors, []);
    await app.close();
    app = null;
    // Electron's real Page Visibility behavior is masked while Playwright is attached.
    const nativeProfile = path.join(profile, 'native');
    fs.mkdirSync(nativeProfile);
    console.log(execFileSync(require('electron'), [path.join(__dirname, 'check-focus-visibility.cjs'), nativeProfile], {encoding:'utf8',timeout:20000}).trim());
    console.log('PASS: keyboard start/pause/resume, frozen pause, reload, view/visibility/reduced-motion suspension, early-end dialog, once-only completion, details-page controls, duration/goal changes, and 3 sizes × 2 themes.');
  } finally {
    if (app) await app.close();
    fs.rmSync(profile, { recursive:true, force:true });
  }
})().catch(error => { console.error(error); process.exitCode=1; });
