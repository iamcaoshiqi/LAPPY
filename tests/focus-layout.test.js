const test = require('node:test');
const assert = require('node:assert/strict');
const { nextFocusLayout } = require('../src/renderer/focus-layout');

test('starting or restoring stays compact until the user expands', () => {
  for (const event of ['start','restore']) assert.equal(nextFocusLayout('compact',event),'compact');
  assert.equal(nextFocusLayout('compact','expand'),'expanded');
  assert.equal(nextFocusLayout('expanded','collapse'),'compact');
  for (const mode of ['compact','expanded','immersive']) {
    for (const event of ['pause','resume','tick','cancel']) assert.equal(nextFocusLayout(mode,event),mode);
    for (const event of ['finish','end']) assert.equal(nextFocusLayout(mode,event),'compact');
  }
});
test('immersive is explicit and does not persist across pages', () => {
  assert.equal(nextFocusLayout('expanded','immerse'),'immersive');
  assert.equal(nextFocusLayout('immersive','exit'),'expanded');
  assert.equal(nextFocusLayout('immersive','leave'),'expanded');
  for (const mode of ['compact','expanded']) assert.equal(nextFocusLayout(mode,'leave'),mode);
});
