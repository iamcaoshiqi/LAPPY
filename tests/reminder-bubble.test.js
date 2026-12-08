const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('a hidden reminder can request its first show before receiving a paint or resize callback', () => {
  const nodes = new Map();
  let deliver;
  const sizes = [];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/pet/reminder.js'), 'utf8'), {
    document: {querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, {scrollHeight:120});
      return nodes.get(selector);
    }},
    innerWidth:336,
    window: {desktopPet:{
      onReminder(callback) { deliver = callback; },
      async resizeReminderBubble({requestId,height}) { sizes.push([requestId,height]); }
    }},
    requestAnimationFrame() {},
    ResizeObserver: class { observe() {} }
  });
  for (const id of ['first','second']) deliver({requestId:id,content:id});
  assert.deepEqual(sizes, [['first',122],['second',122]]);
});
