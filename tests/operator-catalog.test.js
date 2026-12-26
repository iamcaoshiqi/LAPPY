const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const snapshot = require('../src/data/operator-catalog.json');

test('Notion catalog maps each identity to its own bundled assets', () => {
  const { buildOperatorCatalog } = require('../src/operator-catalog');
  const root = path.join(__dirname, '..', '资源');
  const operators = buildOperatorCatalog(root);
  assert.equal(operators.length, snapshot.entries.length);
  assert.equal(new Set(operators.map(op => op.id)).size, operators.length);
  assert.deepEqual(operators.filter(op => op.skin !== 'default').map(op => op.id),
    ['lappland_skin_ezdy', 'splappland_skin_wxdqb', 'amiya_skin_hydz', 'kichisei_skin_hmqj', 'amiya_skin_rry']);
  for (const row of snapshot.entries) {
    const op = operators.find(item => item.id === row.id);
    assert.equal(op.avatarTitle, row.name);
    assert.ok(row.englishName?.trim(), `${row.id}: missing English name`);
    assert.equal(op.subtitle, row.englishName);
    assert.equal(op.avatarSubtitle, row.skin === 'default' ? '' : row.skin);
    assert.equal(op.resourceId, row.id);
    assert.equal(path.basename(op.assetDir).toLowerCase(), row.id);
    for (const field of ['portraitFile', 'largeFile', 'bannerFile']) {
      assert.ok(fs.existsSync(path.join(root, op[field])), `${op.id}: ${field}`);
    }
    assert.equal(op.actions.length, 4);
    for (const action of op.actions) {
      assert.ok(action.file.startsWith(`${row.name}-${row.skin === 'default' ? '默认' : row.skin}-基建-`));
      assert.ok(fs.existsSync(path.join(op.assetDir, action.file)), `${op.id}: ${action.file}`);
    }
  }
  const pair = operators.filter(op => op.avatarTitle === '拉普兰德');
  assert.deepEqual(pair.map(op => op.id), ['lappland', 'lappland_skin_ezdy']);
  assert.equal(pair[1].avatarSubtitle, '典雅噩兆');
  assert.equal(operators.find(op => op.id === 'zuole').category, '近卫');
  assert.equal(operators.find(op => op.id === 'clementia').category, '近卫');
});

test('every supplied identity uses its profession from the resource list', () => {
  const { buildOperatorCatalog } = require('../src/operator-catalog');
  const operators = buildOperatorCatalog(path.join(__dirname, '..', '资源'));
  // Outfits can have a different profession from the default operator.
  const expected = {
    先锋: ['spsilverash'],
    近卫: ['clementia', 'hellagur', 'lappland', 'lappland_skin_ezdy', 'silverash', 'skadi', 'talulah', 'zuole'],
    狙击: ['kichisei', 'kichisei_skin_hmqj', 'wisadel'],
    重装: ['saria', 'shu', 'ulpianus', 'yu'],
    医疗: ['amiya_skin_hydz', 'kaltsit_esperanta', 'ptilopsis'],
    辅助: ['angelina', 'deepcolor', 'spskadi', 'tragodia'],
    术士: ['amiya', 'amiya_skin_rry', 'aphrissa', 'eyjafjalla', 'splappland', 'splappland_skin_wxdqb'],
    特种: ['mokoto_yuki', 'spangelina', 'wang']
  };
  const actual = {};
  for (const operator of operators) (actual[operator.category] ||= []).push(operator.id);
  for (const ids of Object.values(actual)) ids.sort();
  assert.deepEqual(actual, expected);
});
