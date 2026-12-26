const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const modulePath = path.join(__dirname, '../src/renderer/focus-timer.js');
test('focus counts elapsed wall time, excludes pauses, and completes once', () => {
  assert.ok(fs.existsSync(modulePath), 'focus timer is implemented');
  const { FocusTimer } = require(modulePath);
  const timer = new FocusTimer(60);
  timer.start(1000);
  assert.equal(timer.remaining(11000), 50);
  timer.pause(11000);
  assert.equal(timer.remaining(31000), 50);
  timer.start(31000);
  assert.equal(timer.remaining(81000), 0);
  assert.equal(timer.finish(81000), 60);
  assert.equal(timer.finish(82000), 0);
});
test('restoring a running timer accounts for sleep and reload', () => {
  assert.ok(fs.existsSync(modulePath), 'focus timer is implemented');
  const { FocusTimer } = require(modulePath);
  const timer = new FocusTimer(60);
  timer.start(1000);
  const restored = new FocusTimer(60, JSON.parse(JSON.stringify(timer)));
  assert.equal(restored.remaining(121000), 0);
  assert.equal(restored.finish(121000), 60);
});
test('ending early credits only active elapsed time', () => {
  assert.ok(fs.existsSync(modulePath), 'focus timer is implemented');
  const { FocusTimer } = require(modulePath);
  const timer = new FocusTimer(60);
  timer.start(1000);
  timer.pause(11000);
  assert.equal(timer.end(91000), 10);
  assert.equal(timer.remaining(91000), 60);
});

test('a pet opened mid-session changes digits at the same instant as the main timer', () => {
  const { FocusTimer } = require(modulePath);
  const timer = new FocusTimer(180 * 60);
  timer.start(410);
  const pet = new FocusTimer(1500, JSON.parse(JSON.stringify(timer)));
  for (const now of [410, 812, 1409, 1410, timer.deadline - 1]) {
    const next = now + pet.nextTick(now);
    assert.equal(pet.remaining(next - 1), timer.remaining(now));
    assert.equal(pet.remaining(next), timer.remaining(now) - 1);
  }
});
