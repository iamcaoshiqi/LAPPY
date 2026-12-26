const selectTheme = require('./select-theme.cjs');
const { _electron: electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const output = process.env.LAPPY_OUTPUT || path.join(root, 'work/catalog-check');
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-catalog-'));
const snapshot = require('../src/data/operator-catalog.json');
fs.mkdirSync(output, { recursive: true });
const bootstrap = path.join(testDir, 'bootstrap.cjs');
fs.writeFileSync(bootstrap, `const {app}=require('electron');require('node:os').homedir=()=>${JSON.stringify(testDir)};app.setPath('userData',${JSON.stringify(path.join(testDir,'profile'))});require(${JSON.stringify(root+'/src/main.js')});`);
(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [...(process.platform === 'linux' ? ['--no-sandbox','--disable-gpu'] : []), bootstrap] });
  const errors = [];
  app.on('window', page => page.on('pageerror', error => errors.push(error.message)));
  try {
    const page = await app.firstWindow();
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForSelector('.home-portrait');
    const data = await page.evaluate(() => window.desktopPet.getOperators());
    assert.equal(data.operators.length, snapshot.entries.length);
    assert.deepEqual(data.operators.map(op => op.id), snapshot.entries.map(op => op.id));
    await page.locator('.nav-item[data-view="operator"]').click();
    for (const mode of ['large', 'avatar']) {
      await page.locator(`#${mode}-list-mode`).click();
      assert.equal(await page.locator('.operator-card').count(), snapshot.entries.length);
      if(mode==='avatar') assert.equal(await page.locator('[data-operator-id="lappland"] .operator-art img').evaluate(img=>getComputedStyle(img).transform),'none','avatar portrait must not inherit full-art cropping');
      for (const entry of snapshot.entries) {
        const card = page.locator(`.operator-card[data-operator-id="${entry.id}"]`);
        if (mode === 'avatar') {
          const label = entry.skin === 'default' ? entry.name : entry.name + ' · ' + entry.skin;
          assert.equal(await card.getAttribute('aria-label'), label);
          continue;
        }
        assert.equal(await card.locator('strong').textContent(), entry.name);
        assert.equal(await card.locator('small').count(), entry.skin === 'default' ? 0 : 1);
        if (entry.skin !== 'default') assert.equal(await card.locator('small').textContent(), entry.skin);
      }
      for (const category of ['先锋','近卫','狙击','重装','医疗','辅助','术士','特种']) {
        await page.getByRole('button',{name:category,exact:true}).click();
        const ids = await page.locator('.operator-card').evaluateAll(cards => cards.map(card => card.dataset.operatorId));
        assert.deepEqual(ids, snapshot.entries.filter(entry => entry.category === category).map(entry => entry.id), `${mode}: ${category}`);
      }
      await page.getByRole('button',{name:'全部',exact:true}).click();
    }
    await page.locator('#large-list-mode').click();
    for (const [query,id] of [
      ['幻梦奇境','kichisei_skin_hmqj'],['寰宇独奏','amiya_skin_hydz'],['clementia','clementia'],['典雅噩兆','lappland_skin_ezdy'],
      ["Wis'adel",'wisadel'],["Wiš'adel",'wisadel'],['Makoto Yuki','mokoto_yuki'],
      ['赫拉格','hellagur'],['Tragodia','tragodia'],['Eyjafjalla','eyjafjalla'],['塞雷娅','saria'],['溶溶月','amiya_skin_rry']
    ]) {
      await page.locator('#operator-search').fill(query);
      assert.equal(await page.locator('.operator-card').count(), 1, `search ${query}/${id}`);
      assert.equal(await page.locator('.operator-card').getAttribute('data-operator-id'), id);
    }
    await page.locator('#operator-search').fill('no-such-operator');
    assert.equal(await page.locator('.operator-card').count(),0);
    assert.equal(await page.locator('#operator-grid .empty-state').isVisible(),true);
    await page.locator('.empty-state button').click();
    assert.equal(await page.locator('.operator-card').count(),snapshot.entries.length);
    assert.deepEqual(await page.locator('#category-tabs button').allTextContents(), ['全部','先锋','近卫','狙击','重装','医疗','辅助','术士','特种']);

    for (const [width,height] of [[1487,1058],[1020,740]]) {
      await app.evaluate(({BrowserWindow},{width,height}) => BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Lappy').setContentSize(width,height),{width,height});
      for (const theme of ['light','dark']) {
        await selectTheme(page, theme);
        await page.locator('#operator-view').evaluate(el=>el.scrollTop=0);
        await page.screenshot({path:path.join(output,`catalog-${theme}-${width}.png`)});
        const cards = await page.locator('.operator-card').evaluateAll(cards=>cards.map(card=>({name:card.textContent,height:card.getBoundingClientRect().height,overflow:card.scrollWidth>card.clientWidth+2})));
        assert.ok(cards.every(card=>!card.overflow));
        assert.ok(cards.every(card=>Math.abs(card.height-cards[0].height)<2),JSON.stringify(cards));
        if (width===1487 && theme==='light') {
          await page.locator('.operator-card').first().scrollIntoViewIfNeeded();
          await page.waitForFunction(()=>[...document.querySelectorAll('.operator-card img')].slice(0,3).every(img=>img.complete&&img.naturalWidth>0));
          const first = await page.locator('.operator-card').nth(0).boundingBox();
          const second = await page.locator('.operator-card').nth(1).boundingBox();
          await page.screenshot({path:path.join(output,'catalog-pair.png'),clip:{x:first.x,y:first.y,width:second.x+second.width-first.x,height:first.height}});
        }
      }
    }
    for (const entry of snapshot.entries) {
      await page.locator(`.operator-card[data-operator-id="${entry.id}"]`).click();
      assert.equal(await page.locator('#detail-name').textContent(),entry.name);
      assert.equal(await page.locator('#detail-english').innerText(),entry.englishName);
      assert.equal(await page.locator('#detail-skin').isVisible(),entry.skin!=='default');
      assert.equal(await page.locator('#browse-outfits,.outfit-panel').count(),0);
      assert.equal(await page.locator('#detail-quote').textContent(),entry.introduction);
      assert.deepEqual(await page.locator('#asset-list button').allTextContents(),['休闲','互动','坐下','睡觉']);
      await page.locator('#back-to-list').click();
    }
    await selectTheme(page, 'light');
    await page.locator('.operator-card[data-operator-id="lappland"]').click();
    await page.screenshot({path:path.join(output,'detail-default-light.png')});
    await page.locator('#back-to-list').click();
    await page.locator('.operator-card[data-operator-id="lappland_skin_ezdy"]').click();
    for (const action of ['relax','interact','sit','sleep']) {
      await page.locator(`[data-action-id="${action}"]`).click();
      await page.waitForFunction(()=>document.querySelector('#preview-video').readyState>=2);
      await page.waitForFunction(()=>!document.querySelector('#preview-video').hidden);
      assert.ok(await page.locator('#preview-retry').isHidden());
    }
    for (const theme of ['light','dark']) {
      await selectTheme(page, theme);
      await page.screenshot({path:path.join(output,`detail-${theme}.png`)});
    }
    const petWindow = app.waitForEvent('window');
    await page.locator('#select-action').click();
    const pet = await petWindow;
    await page.waitForFunction(async () => {
      const selected = await window.desktopPet.getOperators();
      return selected.petActive && selected.selectedOperatorId === 'lappland_skin_ezdy' && selected.selectedActionId === 'sleep';
    });
    const selected = await page.evaluate(()=>window.desktopPet.getOperators());
    assert.equal(selected.selectedOperatorId,'lappland_skin_ezdy');
    assert.equal(selected.selectedActionId,'sleep');
    await pet.waitForURL('**/pet/pet.html?**');
    await pet.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
    assert.equal(await page.locator('#select-action').textContent(),'✓ 当前桌宠');
    assert.ok(await page.locator('#select-action').isDisabled());
    await page.locator('[data-action-id="sit"]').click();
    assert.equal(await page.locator('#select-action').textContent(),'切换到坐下');
    assert.equal((await page.evaluate(()=>window.desktopPet.getOperators())).selectedActionId,'sleep');
    await page.locator('#select-action').click();
    await page.waitForFunction(()=>document.querySelector('#select-action').textContent==='✓ 当前桌宠');
    assert.equal((await page.evaluate(()=>window.desktopPet.getOperators())).selectedActionId,'sit');
    await page.locator('#back-to-list').click();
    await page.locator('.operator-card[data-operator-id="lappland_skin_ezdy"]').click();
    assert.equal(await page.locator('.asset-row.active').getAttribute('data-action-id'),'sit');
    assert.deepEqual(errors,[]);
    console.log('PASS: all identities; both list modes; default/skin labels; name/skin/ID search; all eight profession filters; no unclassified entries; all detail pages; 4 real videos; skin pet selection; light/dark at 2 sizes; no page errors.');
  } finally { await app.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
