const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-focus-detail-'));
const output = path.join(root, 'output/playwright/focus-detail-implementation');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(profile, 'boot.cjs'), `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile, 'profile'))});require(${JSON.stringify(path.join(root, 'src/main.js'))});`);

(async () => {
  let app;
  try {
    app = await _electron.launch({ executablePath: require('electron'), args: [path.join(profile, 'boot.cjs')], colorScheme: null });
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.waitForSelector('.home-portrait',{state:'attached'});
    await page.locator('#focus-settings').click();
    assert.equal(await page.locator('#focus-duration').getAttribute('role'), 'slider', 'focus details expose the approved duration ruler');
    const slider = page.locator('#focus-duration');
    const preset = minutes => page.locator(`#focus-duration-presets [data-minutes="${minutes}"]`);
    const state = () => page.evaluate(() => ({
      duration:focusTimer.duration, remaining:focusTimer.remaining(), status:focusTimer.status,
      deadline:focusTimer.deadline, total:Number(focusTotals[formatDateValue(new Date())])||0,
      saved:JSON.parse(localStorage.getItem('desktop-lappland:focus') || '{}'),
      homeFrame:homeFocusTimeline.frame, detailFrame:pageFocusTimeline.frame
    }));
    assert.equal((await state()).duration, 1500);
    await preset(45).click();
    assert.equal((await state()).saved.timer.duration, 2700, 'preset persists the real timer');
    await page.locator('#focus-goal').click();
    await page.locator('#focus-goal-menu [data-hours="4"]').click();
    await page.locator('#focus-back').click();
    assert.equal(await page.locator('#focus-clock').textContent(), '45:00');
    assert.equal(await page.locator('#home-focus-goal').textContent(), '4');
    await page.locator('#focus-settings').click();
    await preset(30).click();
    const bounds = await slider.boundingBox();
    const center = { x:bounds.x+bounds.width/2, y:bounds.y+38 };
    const dragTo = async delta => {
      await page.mouse.move(center.x,center.y); await page.mouse.down();
      await page.mouse.move(center.x+delta,center.y,{steps:12});
    };
    await dragTo(-240);
    await page.waitForFunction(()=>document.querySelector('#focus-page-clock').textContent==='45');
    assert.equal(await page.locator('#focus-page-clock').textContent(), '45', 'drag previews the snapped duration');
    assert.equal((await state()).saved.timer.duration, 1800, 'a drag does not save before it is released');
    await page.mouse.up();
    await page.waitForFunction(()=>focusTimer.duration===2700);
    assert.equal((await state()).duration, 2700);
    await preset(30).click();
    await dragTo(-240);
    await slider.dispatchEvent('pointercancel',{pointerId:1});
    await page.mouse.up();
    assert.equal((await state()).duration,1800,'pointer cancellation preserves the committed choice');
    assert.equal(await slider.getAttribute('aria-valuenow'),'30');
    await dragTo(-240);
    await page.evaluate(()=>setActiveView('home'));
    await page.mouse.up();
    assert.equal((await state()).duration,1800,'leaving during a drag does not commit it');
    await page.locator('#focus-settings').click();
    await slider.focus();
    await page.keyboard.press('Home');
    assert.equal((await state()).duration,900);
    await page.keyboard.press('ArrowRight');
    assert.equal((await state()).duration,1200);
    await page.keyboard.press('End');
    assert.equal((await state()).duration,3600);
    await page.keyboard.press('ArrowRight');
    assert.equal((await state()).duration,3600,'keyboard stays at the upper boundary');
    await preset(30).click();
    await dragTo(-80);
    await page.mouse.up();
    await page.waitForFunction(()=>focusTimer.duration===2100);
    assert.equal((await state()).saved.timer.duration,2100,'35 minutes persists independently of presets');
    assert.equal(await page.locator('#focus-duration-presets button').count(),4);
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    await page.locator('#focus-settings').click();
    assert.equal(await slider.getAttribute('aria-valuenow'),'35','custom choice survives reload');
    await preset(30).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal((await state()).duration,2700,'preset radio group supports keyboard selection');
    await preset(30).click();
    await page.locator('#focus-page-start').click();
    await page.waitForFunction(()=>pageFocusTimeline.frame>0&&homeFocusTimeline.frame===0);
    const deadline=(await state()).deadline;
    assert.equal(await slider.isVisible(),false,'settings ruler gives way to progress');
    assert.ok(await preset(15).isDisabled());
    assert.ok(await page.locator('#focus-goal').isEnabled());
    await page.locator('#focus-back').click();
    await page.waitForFunction(()=>homeFocusTimeline.frame===0&&pageFocusTimeline.frame===0);
    assert.equal(await page.locator('#home-view').getAttribute('data-focus-layout'),'compact');
    assert.equal((await state()).deadline,deadline,'navigation shares the same deadline');
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    assert.equal((await state()).deadline,deadline,'running state restores after reload');
    await page.locator('#focus-settings').click();
    await page.locator('#focus-page-start').click();
    const paused=await state();
    const frozen=await page.locator('#focus-page-timeline').innerHTML();
    await page.waitForTimeout(1100);
    assert.equal((await state()).remaining,paused.remaining);
    assert.equal((await state()).detailFrame,0);
    assert.equal(await page.locator('#focus-page-timeline').innerHTML(),frozen,'paused ruler stays still');
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    await page.locator('#focus-settings').click();
    assert.equal((await state()).status,'paused');
    assert.equal((await state()).remaining,paused.remaining);
    await page.locator('#focus-page-end').click();
    await page.locator('#focus-end-dialog button[value=cancel]').click();
    assert.equal((await state()).status,'paused');
    await page.locator('#focus-page-end').click();
    const handle=page.locator('#focus-end-handle');
    const slide=async fraction=>{
      const h=await handle.boundingBox(); const t=await page.locator('.focus-end-slide').boundingBox();
      await page.mouse.move(h.x+h.width/2,h.y+h.height/2); await page.mouse.down();
      await page.mouse.move(h.x+h.width/2+(t.width-h.width-14)*fraction,h.y+h.height/2,{steps:12});
    };
    await handle.press('Enter');
    assert.equal((await state()).status,'paused','Enter alone cannot end');
    await slide(.4); await page.mouse.up();
    assert.equal(await handle.getAttribute('aria-valuenow'),'0','short slide resets');
    assert.equal((await state()).status,'paused');
    await slide(.95); await handle.dispatchEvent('pointercancel',{pointerId:1}); await page.mouse.up();
    assert.equal((await state()).status,'paused','canceled full drag does not confirm');
    for(const theme of ['light','dark']) {
      await page.evaluate(value=>{document.documentElement.dataset.appearance=value;},theme);
      await page.screenshot({path:path.join(output,`end-dialog-${theme}.png`),animations:'disabled'});
    }
    await slide(.95); await page.mouse.up();

    await page.waitForFunction(()=>focusTimer.status==='ready');
    assert.equal((await state()).status,'ready');
    assert.equal((await state()).total,1800-paused.remaining,'early end credits only elapsed time');
    const escapeEndDialog = async () => {
      await page.evaluate(()=>{
        window.focusDialogClosed = new Promise(resolve=>document.querySelector('#focus-end-dialog').addEventListener('close',()=>resolve(true),{once:true}));
      });
      await page.keyboard.press('Escape');
      await page.evaluate(()=>window.focusDialogClosed);
    };
    await page.locator('#focus-page-start').click();
    const nextSession=await state();
    await page.locator('#focus-page-end').click();
    await escapeEndDialog();
    assert.equal((await state()).status,'running','Escape after a previous confirmed end must keep the next session running');
    assert.equal((await state()).deadline,nextSession.deadline);
    assert.equal((await state()).total,nextSession.total);
    await page.locator('#focus-back').click();
    await page.locator('#focus-expand').click();
    await page.locator('#focus-end').click();
    await escapeEndDialog();
    assert.equal((await state()).status,'running','the home end dialog also cancels without reusing an earlier result');
    await page.locator('#focus-settings').click();
    await page.locator('#focus-page-end').click();
    await page.locator('#focus-end-handle').press('End');
    await page.locator('#focus-end-handle').press('Enter');
    await page.waitForFunction(()=>focusTimer.status==='ready');
    await page.evaluate(()=>{
      focusTimer=new FocusTimer(5400);saveFocus();renderFocus();
    });
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    await page.locator('#focus-settings').click();
    assert.equal((await state()).duration,5400,'opening the page preserves a historical duration');
    assert.equal(await page.locator('#focus-page-clock').textContent(),'90');
    assert.equal(await slider.getAttribute('aria-valuenow'),'90');
    assert.equal(await page.locator('#focus-duration-presets button').count(),4);
    await preset(30).click();
    await page.locator('#focus-page-start').click();
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>pageFocusTimeline.frame===0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForFunction(()=>pageFocusTimeline.frame>0);
    const previousTotal=(await state()).total;
    await page.evaluate(()=>{
      focusTimer=new FocusTimer(60,{duration:60,seconds:60,status:'running',deadline:Date.now()+60000});renderFocus();
    });
    await page.locator('#focus-page-end').click();
    await page.evaluate(()=>{focusTimer.deadline=Date.now()+80;});
    await page.waitForFunction(()=>focusTimer.status==='finished');
    assert.equal(await page.locator('#focus-end-dialog').isVisible(),false);
    await page.evaluate(()=>renderFocus());
    assert.equal((await state()).total,previousTotal+60,'completion while confirming end is credited once');
    await preset(30).click();
    await page.evaluate(()=>{
      focusTotals={};focusGoal=3;saveFocus();renderFocus();
    });
    await page.reload();
    await page.waitForSelector('.home-portrait',{state:'attached'});
    await page.locator('#focus-settings').click();
    for (const [width,height] of [[1020,708],[1280,820]]) {
      await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),[width,height]);
      for (const theme of ['light','dark']) {
        await selectTheme(page, theme);
        await page.evaluate(()=>document.fonts.ready);
        const layout=await page.evaluate(()=>{
          const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};
          return {footer:rect('.focus-scrub-footer'),actions:rect('.focus-page-actions'),goal:rect('.focus-scrub-goal'),view:rect('#focus-view'),overflow:document.documentElement.scrollWidth>innerWidth};
        });
        assert.equal(layout.overflow,false);
        assert.ok(layout.goal.right+12<=layout.actions.left,'goal and actions do not overlap');
        assert.ok(layout.footer.bottom<=layout.view.bottom,'controls fit the focus page');
        await page.screenshot({path:path.join(output,`detail-${width}-${theme}.png`),animations:'disabled'});
      }
    }
    await page.evaluate(()=>{
      focusTimer=new FocusTimer(1500,{duration:1500,seconds:1044,status:'paused',deadline:null});renderFocus();
    });
    await page.screenshot({path:path.join(output,'detail-paused-dark.png'),animations:'disabled'});
    assert.deepEqual(errors,[]);
    console.log('PASS: preset/drag/keyboard selection, canceled drag, storage and home synchronization, running/paused reload, legacy duration, once-only credit, reduced motion, and two sizes × two themes.');
  } finally {
    if(app) await app.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
