const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const entries = require('../src/data/operator-catalog.json').entries;
const defaults = entries.slice(0, 4).map(entry => entry.id);
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'lappy-home-picker-'));
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root,'output/playwright/home-picker');
fs.mkdirSync(output,{recursive:true});
const bootstrap = path.join(profile,'bootstrap.cjs');
async function checkPickerRow(page) {
 const row = page.locator('#home-picker-options');
 const input = page.locator('#home-picker-search');
 const slots = () => page.locator('.home-portrait').evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
 const before = await slots();
 const bounds = await page.locator('#home-picker').boundingBox();
 const dock = await page.locator('.home-dock').boundingBox();
 assert.ok(Math.abs(bounds.x-dock.x)<1 && Math.abs(bounds.width-dock.width)<1 && Math.abs(bounds.y+bounds.height-dock.y)<1, JSON.stringify({bounds,dock}));
 const layout = await row.evaluate(el => ({
  width:el.clientWidth, step:el.firstElementChild.getBoundingClientRect().width,
  rows:new Set([...el.children].map(item=>item.offsetTop)).size,
  clipped:[...el.children].filter(item=>item.scrollHeight>item.clientHeight || item.scrollWidth>item.clientWidth).map(item=>item.innerText)
 }));
 assert.ok(Math.abs(layout.width-4*layout.step)<1);
 assert.equal(layout.rows,1);
 assert.deepEqual(layout.clipped,[]);
 await row.hover();
 const waitForSnap = index => page.waitForFunction(index => {
  const el = document.querySelector('#home-picker-options');
  return Math.abs(el.children[index].getBoundingClientRect().left-el.getBoundingClientRect().left)<1;
 },index,{timeout:2500});
 await page.mouse.wheel(0,80);
 await waitForSnap(1);
 await page.mouse.wheel(Math.round(layout.step*1.8),0);
 await waitForSnap(3);
 assert.deepEqual(await slots(),before);
 await input.fill('拉普');
 assert.equal(await row.locator('button').count(),4);
 await waitForSnap(0);
 assert.equal(await row.evaluate(el=>el.matches('.more-left,.more-right')),false);
 await page.screenshot({path:path.join(output,'search-dark.png'),animations:'disabled'});
 const saved = () => page.evaluate(() => [homeOperatorId, appliedOperatorId, localStorage.getItem(homeQuickChoicesKey), localStorage.getItem(homeOperatorKey)]);
 const original = await saved();
 const waitForArt = id => page.waitForFunction(id=>document.querySelector('.home-art').dataset.artwork === id,id);
 const candidate = row.locator('button').nth(1);
 await candidate.hover();
 await candidate.locator('video.playing').waitFor({state:'attached'});
 await waitForArt(defaults[1]);
 const blurClearance = await page.locator('.home-dock').evaluate(el => {
  const blurLeft = el.getBoundingClientRect().left + parseFloat(getComputedStyle(el,'::before').left);
  return blurLeft - document.querySelector('.sidebar').getBoundingClientRect().right;
 });
 assert.ok(blurClearance >= 0, 'the expanded picker blur must not extend behind the sidebar');
 assert.equal(await page.locator('#home-skin').textContent(),'典雅噩兆');
 assert.deepEqual(await saved(),original);
 assert.deepEqual(await slots(),before);
 await page.waitForSelector('.previous-art',{state:'detached'});
 await page.screenshot({path:path.join(output,'hover-dark.png')});
 await candidate.locator('video').waitFor({state:'detached'});
 assert.equal(await candidate.locator('img').isVisible(),true);
 await input.hover();
 await waitForArt(defaults[0]);
 await row.locator('button').nth(2).hover();
 await waitForArt(defaults[2]);
 await page.keyboard.press('Escape');
 await waitForArt(defaults[0]);
 assert.equal(await row.locator('video').count(),0);
 assert.deepEqual(await saved(),original);
 await page.locator('#home-browse').click();
 await input.fill('典雅');
 // Wait until the opening clip reveals the result before moving the pointer.
 await page.locator('#home-picker').evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
 await row.locator('button').hover();
 await waitForArt(defaults[1]);
 await row.hover({position:{x:layout.width-8,y:40}});
 await waitForArt(defaults[0]);
 assert.deepEqual(await saved(),original);
 await page.locator('#home-picker-close').click();
 assert.equal(await input.inputValue(),'');
 assert.equal(await row.locator('button').count(),entries.length);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'home-picker-search');
}

async function checkDockAutoHide(page) {
 const toggle = page.locator('#settings-dock-auto-hide');
 const settings = page.locator('.nav-item[data-view=settings]');
 const home = page.locator('.nav-item[data-view=home]');
 const dock = page.locator('.home-dock');
 const waitForOpacity = value => page.waitForFunction(value =>
  Number(getComputedStyle(document.querySelector('.home-dock')).opacity) === value, value, {timeout:2000});
 await settings.click();
 assert.equal(await toggle.isChecked(), false);
 await toggle.check();
 await page.screenshot({path:path.join(output,'auto-hide-settings.png'),animations:'disabled'});
 await home.click();
 await page.reload();
 await page.waitForSelector('.home-portrait');
 await waitForOpacity(0);
 const zone = await page.locator('.home-dock-zone').boundingBox();
 const x = zone.x + zone.width / 2;
 const bottom = await page.evaluate(() => innerHeight - 4);
 await page.mouse.move(x + zone.width, bottom);
 await page.mouse.move(x, bottom - 50);
 assert.equal(await dock.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
 await page.screenshot({path:path.join(output,'auto-hide-rest.png'),animations:'disabled'});
 await page.mouse.move(x, bottom);
 await waitForOpacity(1);
 await page.mouse.move(x, 150);
 await page.waitForTimeout(150);
 await page.mouse.move(x, zone.y + 10);
 await page.waitForTimeout(500);
 assert.equal(await dock.evaluate(el => getComputedStyle(el).opacity), '1');
 await page.screenshot({path:path.join(output,'auto-hide-revealed.png'),animations:'disabled'});
 await page.locator('#home-browse').click();
 await page.locator('#home-picker-search').hover();
 await page.waitForTimeout(550);
 assert.equal(await dock.evaluate(el => getComputedStyle(el).opacity), '1');
 await page.locator('#home-picker-close').click();
 await waitForOpacity(0);
 await page.locator('#home-add-reminder').focus();
 await page.keyboard.press('Tab');
 await waitForOpacity(1);
 assert.ok(await dock.evaluate(el => el.contains(document.activeElement)));
 await settings.click();
 await toggle.uncheck();
 await home.click();
 await waitForOpacity(1);
}
fs.writeFileSync(bootstrap,`const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(root+'/src/main.js')});`);
(async()=>{
 const app=await _electron.launch({
  executablePath:process.env.LAPPY_EXECUTABLE || require('electron'),
  args:process.env.LAPPY_EXECUTABLE ? [`--user-data-dir=${path.join(profile,'profile')}`] : [bootstrap]
 });
 try {
  const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.waitForSelector('.home-portrait');
  const ids = () => page.locator('.home-portrait').evaluateAll(elements => elements.map(element => element.dataset.operatorId));
  const checkSlots = async (expected, activeSlot) => {
   assert.deepEqual(await ids(), expected);
   assert.equal(await page.locator('.home-portrait[aria-checked="true"]').count(), 1);
   assert.equal(await page.locator('.home-portrait').nth(activeSlot).getAttribute('aria-checked'), 'true');
   const labels = await page.locator('.home-portrait').evaluateAll(buttons => buttons.map(button => ({
    name: button.querySelector('.home-portrait-label').innerText,
    skins: [...button.querySelectorAll('small')].map(skin => skin.innerText)
   })));
   assert.deepEqual(labels, expected.map(id => {
    const entry = entries.find(item => item.id === id);
    return { name: entry.name, skins: entry.skin === 'default' ? [] : [entry.skin] };
   }), 'quick choices visibly distinguish skins from their default operator');
  };
  const waitForPickerClosed = () => page.waitForFunction(() => !document.querySelector('#home-picker').open && document.querySelector('#home-browse').getAttribute('aria-expanded') === 'false');
  const choose = async id => {
   await page.locator('#home-browse').click();
   await page.locator('#home-picker-search').fill(id);
   await page.locator('.home-picker-choice').first().click();
   await waitForPickerClosed();
  };
  assert.equal(await page.locator('.home-portrait').count(),4,'the strip reserves room for four readable names');
  await checkSlots(defaults, 0);
  await checkDockAutoHide(page);
  for (let i=0;i<2;i++) {
   await page.locator('#sidebar-toggle').click();
   await page.waitForTimeout(330);
   const [dock,timer,rail]=await page.evaluate(()=>['.home-dock','.home-focus-card','.sidebar'].map(s=>document.querySelector(s).getBoundingClientRect().bottom));
   assert.ok(Math.abs(dock-timer)<=1 && Math.abs(dock-rail)<=1);
  }
  const checked = page.locator('.home-portrait[aria-current=true]');
  const preview = page.locator('.home-portrait[aria-checked=true]');
  const checkMarkers = async (petSlot, lightSlot) => {
   const markers = await page.locator('.home-portrait').evaluateAll(buttons => buttons.map(button => ({
    ears:button.querySelector('.home-pet-ears').checkVisibility(),
    light:getComputedStyle(button.lastElementChild,'::after').content !== 'none',
    diamond:getComputedStyle(button.firstElementChild,'::before').content !== 'none'
   })));
   assert.deepEqual(markers, defaults.map((_, i) => ({ears:i===petSlot,light:i===lightSlot,diamond:false})));
   assert.ok(await page.locator('#home-portraits').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
   if (petSlot === null) return;
   const label = await checked.locator('.home-portrait-label').boundingBox();
   const ears = checked.locator('.home-pet-ears');
   await ears.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
   const mark = await ears.boundingBox();
   assert.ok(Math.abs(mark.x+mark.width/2-label.x-label.width/2)<1 &&
    Math.abs(label.y-mark.y-mark.height-2)<1, 'the cat sits directly above the name');
   assert.ok(mark.y > (await checked.boundingBox()).y, 'the keyboard focus ring clears the cat');
  };
  await checkMarkers(null,0);
  await page.locator('#home-show-pet').click();
  await checked.waitFor();
  await checkMarkers(0,null);
  const toast = await page.locator('#workbench-feedback').boundingBox();
  assert.ok(toast.y+toast.height <= (await page.locator('.home-dock').boundingBox()).y+1);
  assert.ok(await page.locator('#home-show-pet').isDisabled());
  await page.locator('.home-portrait').nth(1).click();
  await checkMarkers(0,1);
  assert.equal(await checked.locator('.home-pet-ears').evaluate(el => getComputedStyle(el).animationName),'none');
  const labels = () => page.locator('.home-portrait-label').evaluateAll(items => items.map(el => el.getBoundingClientRect().toJSON()));
  const beforeSwitch = await labels();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('#home-show-pet').click();
  await checkMarkers(1,null);
  assert.deepEqual(await labels(),beforeSwitch,'applying a skin keeps all four names in place');
  assert.equal(await checked.locator('.home-pet-ears').evaluate(el => getComputedStyle(el).animationName),'home-pet-hop');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.home-portrait').first().click();
  await page.locator('#home-show-pet').click();
  await checkMarkers(0,null);
  assert.equal(await checked.locator('.home-pet-ears').evaluate(el => getComputedStyle(el).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('.home-portrait').nth(1).click();
  await choose('shu');
  assert.equal(await checked.getAttribute('data-operator-id'),'lappland');
  assert.equal(await preview.getAttribute('data-operator-id'),'shu');
  await page.locator('#home-detail').click();
  await page.locator('#select-action').click();
  await page.locator('.nav-item[data-view=home]').click();
  assert.equal(await checked.getAttribute('data-operator-id'),'shu');
  await checkMarkers(1,null);
  await choose('lappland');
  assert.equal(await checked.count(),0);
  await checkMarkers(null,1);
  await page.locator('#home-show-pet').click();
  assert.equal(await checked.count(),1);
  assert.equal(await checked.getAttribute('aria-checked'),'true');
  await checkMarkers(1,null);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/pet/pet.html')).close());
  await checked.waitFor({state:'detached'});
  await checkMarkers(null,1);
  const dockLayout = () => page.locator('.home-portrait-label, #home-browse').evaluateAll(elements => elements.map(el => {
   const {x,y,width,height} = el.getBoundingClientRect();
   const {fontFamily,fontSize,fontWeight} = getComputedStyle(el);
   return {x,y,width,height,fontFamily,fontSize,fontWeight};
  }));
  for(const theme of ['light','dark']) {
   await page.evaluate(() => {
    localStorage.removeItem('desktop-lappland:home-quick-choices');
    localStorage.removeItem('desktop-lappland:home-operator');
   });
   await page.reload();
   await page.waitForSelector('.home-portrait');
   await checkSlots(defaults, 0);
   await selectTheme(page, theme);
   await page.locator('.home-portrait').nth(3).click();
   await checkSlots(defaults, 3);
   assert.equal(await page.locator('#home-quote').textContent(),entries[3].introduction);
   await page.keyboard.press('ArrowLeft');
   await checkSlots(defaults, 2);
   assert.equal(await page.locator('#home-quote').textContent(),entries[2].introduction);
   await page.keyboard.press('Home');
   assert.equal(await page.locator('#home-name').textContent(),'拉普兰德');
   const controls=await page.locator('.home-portrait').evaluateAll(els=>els.map(el=>({border:getComputedStyle(el).borderTopWidth,background:getComputedStyle(el).backgroundColor,overflow:el.getBoundingClientRect().right>innerWidth})));
   assert.ok(controls.every(c=>c.border==='0px'&&c.background==='rgba(0, 0, 0, 0)'&&!c.overflow),JSON.stringify(controls));
   assert.equal(await page.locator('.home-portrait img').count(),0);
   assert.equal(await page.locator('.home-portrait-label:visible').count(),4);
   assert.ok(await page.locator('.home-portrait-label').evaluateAll(labels => labels.every(label => label.scrollWidth <= label.clientWidth)));
   await page.locator('#home-view h1').click();
   await page.screenshot({path:path.join(output,`home-${theme}.png`),animations:'disabled'});
   await page.locator('#home-portraits').evaluate(el=>el.closest('.home-dock').setAttribute('data-capture','home-picker'));
   await page.locator('[data-capture="home-picker"]').screenshot({path:path.join(output,`module-${theme}.png`),animations:'disabled'});
   const collapsedLayout = await dockLayout();
   assert.ok(await page.locator('#home-portraits').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
   await page.locator('#home-browse').click();
   await page.waitForSelector('#home-picker[open]');
   assert.equal(await page.locator('.home-picker-choice').count(),entries.length);
   await page.screenshot({path:path.join(output,`popup-${theme}.png`),animations:'disabled'});
   assert.deepEqual(await dockLayout(),collapsedLayout,'opening the picker preserves Dock typography and positions');
   const bounds=await page.locator('#home-picker').boundingBox();
   const mistTop = await page.locator('.home-dock').evaluate(el => el.getBoundingClientRect().top + parseFloat(getComputedStyle(el,'::before').top));
   assert.ok(mistTop < bounds.y,'the fade reaches above the picker');
   assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=1020&&bounds.y+bounds.height<=708);
   if (theme==='dark') await checkPickerRow(page);
   await page.locator('#home-picker-search').fill('乌尔');
   assert.equal(await page.locator('.home-picker-choice').count(),1);
   await page.locator('.home-picker-choice').hover();
   await page.waitForSelector('.home-picker-choice.previewing');
   await page.locator('.home-picker-choice').click();
   await waitForPickerClosed();
   assert.equal(await page.locator('#home-picker video').count(),0);
   await checkSlots(['ulpianus', ...defaults.slice(1)], 0);
   assert.equal(await page.locator('#home-name').textContent(),'乌尔比安');
   assert.equal(await page.locator('.home-portrait[aria-checked="true"]').getAttribute('data-operator-id'),'ulpianus');
   await page.locator('#home-browse').click();
   await page.locator('#home-picker-search').fill('不存在的名字');
   assert.ok(await page.locator('.home-picker-empty').isVisible());
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#home-picker').open && document.querySelector('#home-browse').getAttribute('aria-expanded')==='false');
   assert.equal(await page.locator('#home-picker').getAttribute('open'),null);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'home-browse');
  }
  await page.reload();await page.waitForSelector('.home-portrait');
  assert.equal(await page.locator('.home-portrait[aria-checked="true"]').getAttribute('data-operator-id'),'ulpianus');
  await page.locator('#home-browse').click();await page.locator('#home-picker-search').fill('典雅噩兆');
  assert.equal(await page.locator('.home-picker-choice').count(),1);
  await page.locator('.home-picker-choice').click();
  await waitForPickerClosed();
  assert.equal(await page.locator('.home-portrait[aria-checked="true"]').getAttribute('data-operator-id'),'lappland_skin_ezdy');
  const expected = await ids();
  const replacements = ['angelina', 'shu', 'wisadel', 'amiya'];
  for (let index = 0; index < 4; index++) {
   await page.locator('.home-portrait').nth(index).click();
   await checkSlots(expected, index);
   for (const id of ['ulpianus', replacements[index]]) {
    await choose(id);
    expected[index] = id;
    await checkSlots(expected, index);
    assert.equal(await page.locator('.home-portrait').nth(index).evaluate(element => element === document.activeElement), true);
   }
  }
  await page.locator('.home-portrait').nth(1).click();
  await choose(expected[2]);
  expected[1] = expected[2];
  await checkSlots(expected, 1);
  await page.reload();
  await page.waitForSelector('.home-portrait');
  await checkSlots(expected, 1);
  await page.locator('.home-portrait').nth(2).click();
  assert.equal(await page.locator('.home-portrait').nth(2).evaluate(element => element === document.activeElement), true);
  await choose('yu');
  expected[2] = 'yu';
  await checkSlots(expected, 2);
  await page.locator('#home-browse').click();
  await page.keyboard.press('Escape');
  await waitForPickerClosed();
  await checkSlots(expected, 2);
  await page.evaluate(() => {
   localStorage.setItem('desktop-lappland:home-quick-choices', JSON.stringify({ slots: ['lappland','splappland','wisadel','shu'], recent: ['shu','wisadel','splappland','lappland'] }));
   localStorage.setItem('desktop-lappland:home-operator', 'wisadel');
  });
  await page.reload();
  await page.waitForSelector('.home-portrait');
  await checkSlots(['lappland','splappland','wisadel','shu'], 2);
  await choose('angelina');
  await checkSlots(['lappland','splappland','angelina','shu'], 2);
  for (const entry of entries) {
   await choose(entry.id);
   assert.equal(await page.locator('#home-quote').textContent(), entry.introduction, entry.id);
  }
  await page.reload();await page.waitForSelector('.home-portrait');
  assert.equal(await page.locator('#home-quote').textContent(),entries.at(-1).introduction);
  await page.evaluate(() => {
   homeOperator().introduction = '第一行\n第二行 <b>纯文本</b>';
   renderWorkbench();
  });
  assert.equal(await page.locator('#home-quote').textContent(),'第一行\n第二行 <b>纯文本</b>');
  assert.equal(await page.locator('#home-quote b').count(),0);
  await page.evaluate(() => { delete homeOperator().introduction; renderWorkbench(); });
  assert.equal(await page.locator('#home-quote').textContent(),'');
  await choose('lappland');
  await page.emulateMedia({reducedMotion:'reduce'});await page.locator('#home-browse').click();
  assert.equal(await page.locator('#home-picker').evaluate(el=>getComputedStyle(el).animationName),'none');
  await page.locator('.home-picker-choice').nth(1).hover();
  await page.waitForSelector('.home-picker-choice.previewing');
  assert.equal(await page.locator('.home-picker-choice video').count(),0);
  await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#home-picker').open && document.querySelector('#home-browse').getAttribute('aria-expanded')==='false');
  assert.deepEqual(errors,[]);
  console.log('PASS: hover video and artwork rollback; wheel and trackpad snapping; first four catalog entries; all four slots replace independently; repeated and duplicate choices retain positions; reload and legacy history; pointer/keyboard selection; all operators searchable; skin search; popup bounds/focus; both themes; reduced motion; no page errors.');
 }finally{await app.close();fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
