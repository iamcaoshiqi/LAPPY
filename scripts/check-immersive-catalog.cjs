const selectTheme = require('./select-theme.cjs');
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname,'..');
const catalogSize = require('../src/data/operator-catalog.json').entries.length;
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'lappy-gallery-'));
const output = process.env.LAPPY_TEST_OUTPUT || path.join(root,'output/playwright/immersive-gallery');
fs.mkdirSync(output,{recursive:true});
const bootstrap = path.join(profile,'bootstrap.cjs');
fs.writeFileSync(bootstrap,`const {app}=require('electron');require('os').homedir=()=>${JSON.stringify(profile)};app.setPath('userData',${JSON.stringify(path.join(profile,'profile'))});require(${JSON.stringify(root+'/src/main.js')});`);
(async()=>{
 const app=await _electron.launch({executablePath:process.env.LAPPY_EXECUTABLE||require('electron'),args:process.env.LAPPY_EXECUTABLE?[`--user-data-dir=${path.join(profile,'profile')}`]:[bootstrap]});
 try {
  const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForSelector('.home-portrait');
  await page.locator('.nav-item[data-view="operator"]').click();
  assert.equal(await page.locator('.operator-card').count(),catalogSize);
  assert.equal(await page.locator('#large-list-mode').innerText(),'卡片');
  for(const [width,height] of [[1020,708],[1487,1018]]) {
   await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows().find(win=>win.getTitle()==='Lappy').setContentSize(...size),[width,height]);
   for(const theme of ['light','dark']) {
    await selectTheme(page, theme);
    await page.locator('#operator-view').evaluate(el=>el.scrollTop=0);
    const firstRow = await page.locator('.operator-card').evaluateAll(cards=>cards.filter(card=>card.offsetTop===cards[0].offsetTop).map(card=>card.dataset.operatorId));
    assert.equal(firstRow.length,4);
    const cards=await page.locator('.operator-card').evaluateAll(cards=>cards.map(card=>{const r=card.getBoundingClientRect(),copy=card.querySelector('.operator-copy').getBoundingClientRect();return {ratio:r.width/r.height,labelInside:copy.left>=r.left&&copy.right<=r.right&&copy.bottom<=r.bottom,color:getComputedStyle(card.querySelector('strong')).color,overflow:card.scrollWidth>card.clientWidth+1};}));
    assert.ok(cards.every(c=>Math.abs(c.ratio-.75)<.005&&c.labelInside&&!c.overflow&&c.color===(theme==='light'?'rgb(52, 52, 53)':'rgb(240, 240, 240)')),JSON.stringify(cards));
    await page.waitForFunction(()=>[...document.querySelectorAll('.operator-card .operator-art img')].slice(0,4).every(img=>img.complete&&img.naturalWidth>0));
    const centered = await page.evaluate(async () => {
     const {operators} = await window.desktopPet.getOperators();
     return operators.filter(op => !op.artworkMissing).every(op => {
      const card = document.querySelector(`[data-operator-id="${op.id}"].operator-card`);
      const art = card.querySelector('.operator-art').getBoundingClientRect();
      const img = card.querySelector('img').getBoundingClientRect();
      const [l,t,r,b] = op.artworkComposition.focus;
      return Math.abs(img.x + (l+r)/2*img.width - (art.x+art.width/2)) < 2 &&
       Math.abs(img.y + (t+b)/2*img.height - (art.y+art.height*.44)) < 2 &&
       parseFloat(getComputedStyle(card.querySelector('.album-face')).borderTopWidth) > 0;
     });
    });
    assert.ok(centered, 'every focal subject is centered within its bordered card');
    await page.screenshot({path:path.join(output,`gallery-${theme}-${width}.png`),animations:'disabled'});
   }
  }
  const last = page.locator('.operator-card').last();
  await last.scrollIntoViewIfNeeded();
  const pos=await page.locator('#operator-view').evaluate(el=>el.scrollTop);
  assert.ok(pos>0);
  const hitBoxBefore=await last.boundingBox();
  for (const x of [8,hitBoxBefore.width-8]) for (const y of [8,hitBoxBefore.height-8]) {
   await last.hover({position:{x,y}});
   await page.waitForTimeout(110);
   assert.deepEqual(await last.boundingBox(),hitBoxBefore);
   assert.notEqual(await last.locator('.album-face').evaluate(el=>getComputedStyle(el).transform),'none');
  }
  await last.click();
  assert.equal(await page.evaluate(()=>selectedOperatorId),await last.getAttribute('data-operator-id'));
  await page.locator('#back-to-list').click();
  assert.equal(await page.locator('#operator-view').evaluate(el=>el.scrollTop),pos);
  assert.ok(await last.evaluate(el=>el===document.activeElement));
  assert.equal(await page.locator('.operator-card[aria-current="true"]').count(),0,'no current desktop pet before applying');
  await page.locator('.operator-card[data-operator-id="shu"]').click();
  assert.equal((await page.evaluate(()=>window.desktopPet.getOperators())).petActive,false,'preview does not start a pet');
  await page.locator('#select-action').click();
  await page.locator('#back-to-list').click();
  await page.waitForSelector('.operator-card[data-operator-id="shu"][aria-current="true"]');
  await page.locator('.operator-card[data-operator-id="wisadel"]').click();
  await page.locator('#back-to-list').click();
  assert.equal(await page.locator('.operator-card[aria-current="true"]').getAttribute('data-operator-id'),'shu','browsing another card must not change current pet');
  await page.reload();await page.waitForSelector('.home-portrait');
  await page.locator('.nav-item[data-view="operator"]').click();
  await page.waitForSelector('.operator-card[data-operator-id="shu"][aria-current="true"]');
  await page.locator('#avatar-list-mode').click();
  assert.equal(await page.locator('.operator-card[data-operator-id="lappland"] img').evaluate(el=>getComputedStyle(el).transform),'none');
  assert.equal(await page.locator('.operator-current:visible').count(),1);
  assert.equal(await page.locator('.operator-card[aria-current="true"]').getAttribute('data-operator-id'),'shu');
  assert.ok(await page.locator('.operator-art').evaluateAll(arts => arts.every(art =>
   getComputedStyle(art).borderRadius === '50%' && art.clientWidth === art.clientHeight)));
  await page.screenshot({path:path.join(output,'avatars-current-pet.png'),animations:'disabled'});
  const first = page.locator('.avatar-mode .operator-card').first();
  const hit=await first.boundingBox();
  await first.hover();
  await page.waitForTimeout(220);
  assert.deepEqual(await first.boundingBox(),hit);
  await page.mouse.down();
  await page.mouse.move(hit.x+hit.width/2+15,hit.y+hit.height/2,{steps:4});
  await page.mouse.up();
  assert.equal(await page.locator('#operator-detail-page').isVisible(),false);
  await first.click();
  assert.ok(await page.locator('#operator-detail-page').isVisible());
  await page.locator('#back-to-list').click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.operatorId),'lappland_skin_ezdy');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(()=>selectedOperatorId),'lappland_skin_ezdy');
  await page.locator('#back-to-list').click();
  await page.locator('#operator-search').fill('典雅噩兆');
  assert.equal(await page.locator('.operator-card').count(),1);
  await page.locator('#operator-search').fill('不存在的干员');
  await page.locator('.empty-state button').click();
  assert.equal(await page.locator('.operator-card').count(),catalogSize);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Lappy').setContentSize(1020,708));
  await page.waitForTimeout(220);
  const grid=page.locator('#operator-grid');
  assert.ok(await grid.evaluate(el=>el.scrollHeight===el.clientHeight && el.scrollWidth===el.clientWidth),'all avatars fit at default size');
  await page.screenshot({path:path.join(output,'honeycomb-default.png')});
  await page.evaluate(()=>{
   operators.push(...operators.map(op=>({...op,id:op.id+'-extra'})));
   renderOperatorGrid();
  });
  const mid=await grid.boundingBox();
  const start=await grid.evaluate(el=>el.scrollTop);
  assert.ok(start>0);
  await page.mouse.move(mid.x+mid.width/2,mid.y+mid.height/2);
  await page.mouse.down();
  await page.mouse.move(mid.x+mid.width/2,mid.y+mid.height/2-90,{steps:8});
  await page.mouse.up();
  assert.ok(await grid.evaluate(el=>el.scrollTop)>start);
  assert.equal(await page.locator('#operator-detail-page').isVisible(),false);
  await page.evaluate(size=>{operators.splice(size);renderOperatorGrid();},catalogSize);
  await page.locator('#large-list-mode').click();
  const card=page.locator('.operator-card[data-operator-id="lappland"]');
  await card.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  assert.notEqual(await card.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  await page.emulateMedia({reducedMotion:'reduce'});await card.hover();
  assert.equal(await card.evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
  assert.equal(await card.evaluate(el=>getComputedStyle(el).transform),'none');
  const pet=(await app.windows()).find(window=>window!==page);
  await pet.close();
  await page.waitForFunction(()=>!document.querySelector('.operator-card[aria-current="true"]'));
  assert.deepEqual(errors,[]);
  console.log('PASS: all cards, 3:4 at both sizes/themes, readable inset text, preview/apply distinction, current-pet refresh/close sync, avatar mode, keyboard focus, reduced motion; no page errors.');
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
