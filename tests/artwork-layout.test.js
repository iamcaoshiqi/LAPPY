const test = require('node:test');
const assert = require('node:assert/strict');
const { composeArtwork } = require('../src/renderer/artwork-layout');

const focalBounds = [0.37, 0.35, 0.59, 0.70];
const layout = { scale: 1.12, x: 0.52, y: 0.48 };

test('Aphrissa keeps the approved full-scene framing on the 1332 × 864 home page', () => {
  const { focus, home } = require('../src/data/artwork-layout.json').aphrissa;
  // Collapsed sidebar. The artwork canvas starts 78px from the window's left edge.
  const gap = { x: 374, y: 68, width: 478, height: 495 };
  const frame = composeArtwork(1242, 864, gap, focus, home);
  assert.ok(Math.abs(frame.size - 1350) < 1);
  assert.ok(Math.abs(78 + frame.left + frame.size * 0.515 - 700) < 1);
  assert.ok(Math.abs(frame.top + frame.size * 0.204 - 78) < 1);
});

test('Talulah leaves the dragon visible above reminders and keeps the face clear of the cards', () => {
  const { focus, home } = require('../src/data/artwork-layout.json').talulah;
  const gap = { x: 374, y: 68, width: 478, height: 495 };
  const frame = composeArtwork(1242, 864, gap, focus, home);
  assert.ok(home.fullScene && frame.size >= 1500);
  const faceX = frame.left + 0.465 * frame.size;
  const faceY = frame.top + 0.505 * frame.size;
  assert.ok(faceX > gap.x && faceX < gap.x + gap.width);
  assert.ok(faceY > gap.y && faceY < gap.y + gap.height);
  const dragonY = frame.top + 0.395 * frame.size;
  assert.ok(dragonY > 60 && dragonY < 109);
});

test('Kaltsit fills the home scene with her boots left of the timer and above the Dock', () => {
  const { focus, home } = require('../src/data/artwork-layout.json').kaltsit_esperanta;
  // 1332 × 864, collapsed sidebar. Coordinates relative to the artwork canvas.
  const gap = { x: 427, y: 68, width: 459, height: 553 };
  const frame = composeArtwork(1254, 864, gap, focus, home);
  assert.ok(home.fullScene && frame.size >= 1600);
  const faceX = frame.left + 0.508 * frame.size;
  assert.ok(faceX > gap.x && faceX < gap.x + gap.width);
  assert.ok(frame.left + 0.48 * frame.size < 648, 'boots clear the timer');
  assert.ok(frame.top + 0.745 * frame.size < 763, 'feet clear the Dock');
  const mechanicalHeadY = frame.top + 0.32 * frame.size;
  assert.ok(mechanicalHeadY > 0 && mechanicalHeadY < 109);
});

test('large artwork bleeds beyond the UI gap while the focal subject stays unobstructed', () => {
  const gap = { x: 290, y: 60, width: 300, height: 360 };
  const result = composeArtwork(840, 700, gap, focalBounds, layout);
  assert.ok(result.size >= 840, 'illustration stays large rather than becoming a narrow inset');
  assert.ok(result.left < gap.x && result.left + result.size > gap.x + gap.width, 'scenery extends outside the UI gap');
  assert.ok(result.left + focalBounds[0] * result.size >= gap.x);
  assert.ok(result.left + focalBounds[2] * result.size <= gap.x + gap.width);
  assert.ok(result.top + focalBounds[1] * result.size >= gap.y);
  assert.ok(result.top + focalBounds[3] * result.size <= gap.y + gap.height);
});

test('individual placement adjusts both coordinates without letting the face drift behind UI', () => {
  const gap = { x: 280, y: 50, width: 400, height: 400 };
  const a = composeArtwork(900, 700, gap, focalBounds, { scale: 1, x: 0.3, y: 0.3 });
  const b = composeArtwork(900, 700, gap, focalBounds, { scale: 1, x: 0.7, y: 0.7 });
  assert.equal(a.size, b.size);
  assert.ok(b.left > a.left && b.top > a.top);
  const narrow = composeArtwork(840, 700, { ...gap, width: 160 }, focalBounds, layout);
  assert.ok(narrow.size < a.size);
  assert.ok(narrow.left + focalBounds[0] * narrow.size >= gap.x - 0.01);
  assert.ok(narrow.left + focalBounds[2] * narrow.size <= gap.x + 160.01);
});
