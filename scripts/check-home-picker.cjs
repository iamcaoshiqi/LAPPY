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
  for(const theme of ['light','dark']) {
   await page.evaluate(() => {
    localStorage.removeItem('desktop-lappland:home-quick-choices');
    localStorage.removeItem('desktop-lappland:home-operator');
   });
   await page.reload();
   await page.waitForSelector('.home-portrait');
   await checkSlots(defaults, 0);
   await page.locator(`.theme-control [data-theme-choice="${theme}"]`).click();
   await page.locator('.home-portrait').nth(3).click();
   await checkSlots(defaults, 3);
   assert.equal(await page.locator('#home-quote').textContent(),entries[3].introduction);
   await page.keyboard.press('ArrowLeft');
   await checkSlots(defaults, 2);
   assert.equal(await page.locator('#home-quote').textContent(),entries[2].introduction);
   await page.keyboard.press('Home');
   assert.equal(await page.locator('#home-name').textContent(),'拉普兰德');
   const controls=await page.locator('.home-portrait').evaluateAll(els=>els.map(el=>({border:getComputedStyle(el).borderTopWidth,background:getComputedStyle(el).backgroundColor,overflow:el.scrollWidth>el.clientWidth+1})));
   assert.ok(controls.every(c=>c.border==='0px'&&c.background==='rgba(0, 0, 0, 0)'&&!c.overflow),JSON.stringify(controls));
   await page.locator('#home-view h1').click();
   await page.screenshot({path:path.join(output,`home-${theme}.png`),animations:'disabled'});
   await page.locator('#home-portraits').evaluate(el=>el.closest('.wb-panel').setAttribute('data-capture','home-picker'));
   await page.locator('[data-capture="home-picker"]').screenshot({path:path.join(output,`module-${theme}.png`),animations:'disabled'});
   await page.locator('#home-browse').click();
   await page.waitForSelector('#home-picker[open]');
   assert.equal(await page.locator('.home-picker-choice').count(),entries.length);
   await page.screenshot({path:path.join(output,`popup-${theme}.png`),animations:'disabled'});
   const bounds=await page.locator('#home-picker').boundingBox();
   assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=1020&&bounds.y+bounds.height<=708);
   await page.locator('#home-picker-search').fill('乌尔');
   assert.equal(await page.locator('.home-picker-choice').count(),1);
   await page.locator('.home-picker-choice').click();
   await waitForPickerClosed();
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
  assert.equal(await page.locator('#home-quote').textContent(),'别来无恙，我的盟友。');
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
  await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#home-picker').open && document.querySelector('#home-browse').getAttribute('aria-expanded')==='false');
  assert.deepEqual(errors,[]);
  console.log('PASS: first four catalog entries; all four slots replace independently; repeated and duplicate choices retain positions; reload and legacy history; pointer/keyboard selection; all operators searchable; skin search; popup bounds/focus; both themes; reduced motion; no page errors.');
 }finally{await app.close();fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
