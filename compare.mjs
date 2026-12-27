// Compare equally sized RGBA buffers. Threshold is the maximum channel delta.
export function comparePixels(before, after, threshold=16) {
  if (before.length !== after.length || before.length % 4 !== 0) throw new RangeError('RGBA buffers must have equal lengths.');
  if (!Number.isFinite(threshold) || threshold<0 || threshold>255) throw new RangeError('Threshold must be between 0 and 255.');
  const heatmap = new Uint8ClampedArray(before.length);
  let changed=0;
  for (let i=0;i<before.length;i+=4) {
    const delta=Math.max(...[0,1,2,3].map(c=>Math.abs(before[i+c]-after[i+c])));
    if (delta>threshold) {
      changed++;
      heatmap.set([255,75,64,Math.max(100,delta)],i);
    }
  }
  const total=before.length/4;
  return {changed,total,percent:total?100*changed/total:0,heatmap};
}
