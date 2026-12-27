import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePixels} from '../compare.mjs';
test('identical images have no changes',()=>{
  const a=new Uint8ClampedArray([10,20,30,255]);
  assert.equal(comparePixels(a,a).percent,0);
});
test('threshold excludes small changes and counts larger ones',()=>{
  const a=[0,0,0,255, 10,10,10,255], b=[16,0,0,255, 50,10,10,255];
  const r=comparePixels(a,b,16);
  assert.equal(r.changed,1);assert.equal(r.percent,50);
  assert.equal(r.heatmap[3],0);assert.ok(r.heatmap[7]>0);
});
test('invalid buffers and thresholds are rejected',()=>{
  assert.throws(()=>comparePixels([1],[1]),RangeError);
  assert.throws(()=>comparePixels([],[],256),RangeError);
  assert.equal(comparePixels([],[]).percent,0);
});
