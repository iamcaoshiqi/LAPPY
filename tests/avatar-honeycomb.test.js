const test = require('node:test');
const assert = require('node:assert/strict');
const { layoutHoneycomb } = require('../src/renderer/avatar-honeycomb');
const catalogSize = require('../src/data/operator-catalog.json').entries.length;

for (const count of [0,1,3,7,27,catalogSize,54]) {
  test(`${count} entries retain unique centers and non-overlapping circles`, () => {
    for (const [width,height] of [[760,402],[360,245],[1160,690]]) {
      const points = layoutHoneycomb(count,width,height);
      assert.equal(points.length,count);
      if (count === 1) assert.deepEqual([points[0].x,points[0].y],[width/2,height/2]);
      for (const [i,a] of points.entries()) {
        assert.ok(a.diameter >= 60);
        for (const b of points.slice(0,i)) {
          assert.ok(Math.hypot(a.x-b.x,a.y-b.y) >= (a.diameter+b.diameter)/2);
        }
        if (count <= catalogSize && width >= 760) {
          assert.ok(Math.min(a.x,a.y,width-a.x,height-a.y) >= a.diameter/2);
        }
      }
    }
  });
}
test('27 operators form five centered alternating rows',()=>{
  const points = layoutHoneycomb(27,760,402);
  assert.deepEqual([...new Set(points.map(p=>p.y))].map(y=>points.filter(p=>p.y===y).length),[5,6,5,6,5]);
});
