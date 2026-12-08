const test = require('node:test');
const assert = require('node:assert/strict');
const {managerWindowBounds, managerContentZoom, fitManagerBounds, roundedPetMenuShape} = require('../src/windows-window');

test('manager stays inside a small Windows work area including native borders', () => {
  const bounds = managerWindowBounds({x:0,y:0,width:1093,height:582});
  assert.equal(bounds.width,1020);
  assert.equal(bounds.height,582);
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 1093);
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 582);
  assert.ok(bounds.minHeight <= bounds.height);
  assert.ok(bounds.minWidth <= bounds.width);
});

test('manager opens on the selected monitor even when its coordinates are negative', () => {
  const bounds = managerWindowBounds({x:-1920,y:40,width:1920,height:1040});
  assert.equal(bounds.width,1020);
  assert.equal(bounds.height,740);
  assert.equal(bounds.x,-1470);
  assert.equal(bounds.y,190);
});

test('small client areas retain access to the full existing UI after fitting', () => {
  for (const [width,height] of [[1004,543],[784,556],[666,460]]) {
    const zoom = managerContentZoom(width,height);
    assert.ok(zoom > 0 && zoom <= 1);
    assert.ok(width / zoom >= 1020 - 0.01);
    assert.ok(height / zoom >= 700 - 0.01);
  }
});

test('normal and maximized windows do not enlarge the UI', () => {
  assert.equal(managerContentZoom(1020,700),1);
  assert.equal(managerContentZoom(1920,1040),1);
});

test('moving a large-screen window to a smaller monitor fits its bounds and minimums', () => {
  const result = fitManagerBounds({x:2000,y:100,width:1400,height:900}, {x:1920,y:0,width:1093,height:582});
  assert.deepEqual(result, {x:1920,y:0,width:1093,height:582,minWidth:1020,minHeight:582});
});

test('a removed display restores an offscreen window inside the remaining work area', () => {
  const result = fitManagerBounds({x:-1800,y:100,width:1020,height:740}, {x:0,y:0,width:1920,height:1040});
  assert.deepEqual(result, {x:0,y:100,width:1020,height:740,minWidth:1020,minHeight:740});
});

test('the opaque pet menu covers its full card except for four symmetric circular corners', () => {
  const width = 268, height = 320;
  const shape = roundedPetMenuShape(width,height);
  for (let y = 0; y < height; y++) {
    const rows = shape.filter(r => y >= r.y && y < r.y + r.height);
    assert.equal(rows.length, 1, `one continuous span on row ${y}`);
    const row = rows[0];
    const dy = Math.max(0, 16 - Math.min(y + 0.5, height - y - 0.5));
    const inset = Math.round(16 - Math.sqrt(16 ** 2 - dy ** 2));
    assert.equal(row.x, inset);
    assert.equal(row.x + row.width, width - inset);
  }
});
