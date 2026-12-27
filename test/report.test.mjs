import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReport} from '../report.mjs';
test('standalone report includes metrics and escapes labels',()=>{
  const html=buildReport({title:'<Example>',before:'data:image/png;base64,AA',after:'b',heatmap:'c',percent:2.5,changed:10,width:5,height:8,threshold:16});
  assert.match(html,/&lt;Example&gt;/);
  assert.match(html,/2.50% changed/);
  assert.match(html,/Difference heatmap/);
  assert.doesNotMatch(html,/<Example>/);
});
