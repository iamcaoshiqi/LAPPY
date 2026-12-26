const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { createOperatorCatalog } = require('../src/operator-catalog');
const { resolveHomeOperator } = require('../src/renderer/operator-selection');
const root = path.resolve(__dirname, '..');
const catalog = createOperatorCatalog(root);
test('outfits share their operator signature and retain English text without assets', () => {
  const missing = createOperatorCatalog(path.join(root, 'missing-app'), path.join(root, '资源'));
  for (const [index, operator] of catalog.entries()) {
    const id = operator.id.split('_skin_')[0];
    assert.ok(operator.signature, `${id}: missing signature`);
    assert.equal(fileURLToPath(operator.signature.src),
      path.join(root, 'src', 'renderer', 'assets', 'signatures', `${id}.png`));
    assert.ok(operator.signature.width > 0 && operator.signature.height > 0);
    assert.match(operator.signature.color, /^#[0-9a-f]{6}$/i);
    assert.equal(missing[index].signature, null);
    assert.equal(missing[index].subtitle, operator.subtitle);
  }
});

test('retains catalog identities and maps available playback and artwork', () => {
  assert.equal(catalog.length, require('../src/data/operator-catalog.json').entries.length);
  assert.equal(new Set(catalog.map(op => op.id)).size, catalog.length);
  for (const op of catalog) {
    assert.equal(op.resourceOperatorId, op.id);
    assert.equal(op.artworkMissing, false);
    assert.ok(op.artworkComposition?.home && op.artworkComposition.detail, op.id);
    assert.equal(op.resourceNotice, '');
    assert.equal(op.actions.length, 4);
    for (const src of [op.artworkSrc, op.portraitSrc, op.largeSrc, op.bannerSrc, ...op.actions.flatMap(a => [a.src,a.previewSrc])]) {
      assert.ok(fs.statSync(fileURLToPath(src)).size > 0, src);
    }
    for (const action of op.actions) {
      assert.ok(action.previewLayout?.width > 0 && action.previewLayout.height > 0, op.id);
      assert.equal(path.basename(path.dirname(fileURLToPath(action.src))).toLowerCase(), op.id);
      assert.ok(path.basename(fileURLToPath(action.src)).startsWith(`${op.name}-${op.skin === 'default' ? '默认' : op.skin}-基建-`));
      assert.equal(fileURLToPath(action.previewSrc), path.join(root, '资源', 'UI', '动作', op.id, `${action.id}.png`));
    }
    assert.equal(op.actions.find(a => a.id === 'interact').playback, '1.00S');
  }
});
test('home selection defaults safely and restores a saved catalog identity', () => {
  for (const id of [undefined,null,'','missing',{},'lappland']) assert.equal(resolveHomeOperator(catalog,id).id,'lappland');
  assert.equal(resolveHomeOperator(catalog,'shu').id,'shu');
  assert.equal(resolveHomeOperator([], 'shu'), undefined);
});
test('migrates previous lpld saved identities to their Notion IDs', () => {
  for (const [oldId,newId] of [['lappland-decadenza','splappland'],['lappland-humble','splappland_skin_wxdqb'],['lappland-elegant-omen','lappland_skin_ezdy'],['zuo-le','zuole']]) {
    assert.equal(resolveHomeOperator(catalog,oldId).id,newId);
  }
});

test('all portraits and illustrations use the selected identity including skins', () => {
  const shu = catalog.find(op => op.id === 'shu');
  assert.ok(decodeURI(shu.portraitSrc).endsWith('/头像/shu.png'));
  assert.ok(decodeURI(shu.artworkSrc).endsWith('/立绘/shu.png'));
  assert.notEqual(shu.portraitSrc, catalog[0].portraitSrc);
  for (const op of catalog) {
    assert.equal(fileURLToPath(op.portraitSrc), path.join(root, '资源', 'UI', '头像', `${op.id}.png`));
    for (const field of ['artworkSrc', 'largeSrc', 'bannerSrc']) {
      assert.equal(fileURLToPath(op[field]), path.join(root, '资源', 'UI', '立绘', `${op.id}.png`));
    }
  }
});

test('home quick choices start with the first four catalog entries, including skins', () => {
  const { getHomeQuickChoices } = require('../src/renderer/operator-selection');
  assert.deepEqual(getHomeQuickChoices(catalog).map(op => op.id), ['lappland','lappland_skin_ezdy','splappland','splappland_skin_wxdqb']);
  const reordered = [catalog[5], catalog[1], catalog[8], catalog[2], catalog[0]];
  assert.deepEqual(getHomeQuickChoices(reordered), reordered.slice(0, 4));
  assert.deepEqual(getHomeQuickChoices([]), []);
  assert.deepEqual(getHomeQuickChoices(catalog.slice(0, 2)), catalog.slice(0, 2));
});

test('each quick slot replaces its own operator and retains the other three positions', () => {
  const { updateHomeQuickChoices } = require('../src/renderer/operator-selection');
  const defaults = ['lappland','lappland_skin_ezdy','splappland','splappland_skin_wxdqb'];
  assert.deepEqual(updateHomeQuickChoices(catalog).slots, defaults);
  for (let index = 0; index < 4; index++) {
    let state = updateHomeQuickChoices(catalog, defaults[index], { slots: defaults, activeSlot: index });
    assert.deepEqual(state.slots, defaults, 'clicking a quick choice must preserve all positions');
    for (const id of ['ulpianus', 'angelina']) {
      const expected = defaults.slice();
      expected[index] = id;
      state = updateHomeQuickChoices(catalog, id, state);
      assert.deepEqual(state.slots, expected, `only slot ${index + 1} changes`);
      assert.equal(state.activeSlot, index);
      state = updateHomeQuickChoices(catalog, id, JSON.parse(JSON.stringify(state)));
      assert.deepEqual(state.slots, expected, 'reload preserves the chosen positions');
      assert.equal(state.activeSlot, index);
    }
  }
});

test('choosing an operator already in another slot only changes the active slot', () => {
  const { updateHomeQuickChoices } = require('../src/renderer/operator-selection');
  let state = { slots: ['lappland','shu','wisadel','ulpianus'], activeSlot: 1 };
  state = updateHomeQuickChoices(catalog, 'wisadel', state);
  assert.deepEqual(state.slots, ['lappland','wisadel','wisadel','ulpianus']);
  assert.equal(state.activeSlot, 1);
  state = updateHomeQuickChoices(catalog, 'wisadel', JSON.parse(JSON.stringify(state)));
  assert.deepEqual(state.slots, ['lappland','wisadel','wisadel','ulpianus']);
  assert.equal(state.activeSlot, 1);
  state = updateHomeQuickChoices(catalog, 'wisadel', { ...state, activeSlot: 2 });
  state = updateHomeQuickChoices(catalog, 'angelina', state);
  assert.deepEqual(state.slots, ['lappland','wisadel','angelina','ulpianus']);
  assert.equal(state.activeSlot, 2);
});

test('existing quick-choice history retains positions and restores the selected slot', () => {
  const { updateHomeQuickChoices } = require('../src/renderer/operator-selection');
  const slots = ['lappland','splappland','wisadel','shu'];
  for (let index = 0; index < 4; index++) {
    const state = updateHomeQuickChoices(catalog, slots[index], { slots, recent: slots.slice().reverse() });
    assert.deepEqual(state.slots, slots);
    assert.equal(state.activeSlot, index);
  }
  assert.deepEqual(updateHomeQuickChoices(catalog, 'ulpianus').slots, ['ulpianus','lappland_skin_ezdy','splappland','splappland_skin_wxdqb']);
  const state = { slots, activeSlot: 2 };
  assert.deepEqual(updateHomeQuickChoices(catalog, undefined, state), state);
});

test('quick slots recover from invalid saved data and small catalogs', () => {
  const { updateHomeQuickChoices } = require('../src/renderer/operator-selection');
  const defaults = ['lappland','lappland_skin_ezdy','splappland','splappland_skin_wxdqb'];
  for (const saved of [null, {}, { slots: 'invalid', activeSlot: 99 }]) {
    assert.deepEqual(updateHomeQuickChoices(catalog, undefined, saved).slots, defaults);
  }
  for (const activeSlot of [-1, 99, '2']) {
    const state = updateHomeQuickChoices(catalog, 'shu', { slots: ['missing','shu',null,'splappland'], activeSlot });
    assert.deepEqual(state.slots, ['lappland','shu','lappland_skin_ezdy','splappland']);
    assert.equal(state.activeSlot, 1);
  }
  assert.deepEqual(updateHomeQuickChoices([], 'shu').slots, []);
  assert.deepEqual(updateHomeQuickChoices(catalog.slice(0,2)).slots, ['lappland','lappland_skin_ezdy']);
});
