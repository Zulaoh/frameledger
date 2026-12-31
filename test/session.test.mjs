import test from 'node:test';
import assert from 'node:assert/strict';
import { listed, record, standing } from '../session.mjs';

const frames = () => ['shop/cart.png', 'shop/checkout.png', 'account/orders.png'].map(name => ({ name }));
const names = list => list.map(frame => frame.name);

test('the search needs every word, in any order and case', () => {
  const list = frames();
  assert.deepEqual(names(listed(list, { query: 'CHECK shop' })), ['shop/checkout.png']);
  assert.deepEqual(names(listed(list, { query: 'nothing' })), []);
  assert.equal(listed(list, {}).length, 3);
});

test('the filter follows decisions, and the open screenshot stays listed', () => {
  const list = frames();
  list[0].verdict = 'accepted';
  assert.deepEqual(names(listed(list, { show: 'open' })), ['shop/checkout.png', 'account/orders.png']);
  assert.deepEqual(names(listed(list, { show: 'open' }, list[0])), names(list));
  assert.deepEqual(names(listed(list, { show: 'accepted' })), ['shop/cart.png']);
});

test('an entry covers only the screenshots it still decides', () => {
  const [log, list] = [[], frames()];
  record(log, list, 'accepted', 1);
  record(log, [list[1]], undefined);
  record(log, [list[2]], 'rejected', 2);
  assert.deepEqual(log.map(entry => entry.verdict), ['rejected', 'accepted'], 'newest first, and an undo is no entry');
  assert.deepEqual(log.map(entry => names(standing(entry))), [['account/orders.png'], ['shop/cart.png']]);
  record(log, [], 'accepted');
  assert.equal(log.length, 2, 'nothing written, nothing listed');
});
