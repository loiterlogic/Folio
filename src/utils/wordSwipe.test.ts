import test from 'node:test';
import assert from 'node:assert/strict';
import { getWordSwipeAxis, getWordTrayOffset, settleWordSwipe } from './wordSwipe';

test('gradual movement keeps tracking until the user commits to an axis', () => {
  for (const dx of [-2, -4, -6]) assert.equal(getWordSwipeAxis(dx, 2), null);
  assert.equal(getWordSwipeAxis(-8, 2), 'horizontal');
  assert.equal(getWordSwipeAxis(9, 8), null);
  assert.equal(getWordSwipeAxis(15, 9), 'horizontal');
  assert.equal(getWordSwipeAxis(3, -12), 'vertical');
  assert.equal(getWordSwipeAxis(18, 18), 'vertical');
});

test('short deliberate swipes open left and close right, with a shortcut for flicks', () => {
  assert.equal(settleWordSwipe(false, -33, 350), true);
  assert.equal(settleWordSwipe(true, 29, 350), false);
  assert.equal(settleWordSwipe(false, -19, 42), true);
  assert.equal(settleWordSwipe(true, 19, 42), false);
  assert.equal(settleWordSwipe(false, -19, 120), false);
  assert.equal(settleWordSwipe(true, 19, 120), true);
  assert.equal(settleWordSwipe(false, -8, 12), false);
  assert.equal(settleWordSwipe(false, 60, 120), false);
  assert.equal(settleWordSwipe(true, -60, 120), true);
});

test('tray follows the finger and stays inside its movement bounds', () => {
  assert.equal(getWordTrayOffset(false, -32, 164), 132);
  assert.equal(getWordTrayOffset(true, 30, 164), 30);
  assert.equal(getWordTrayOffset(false, -200, 164), 0);
  assert.equal(getWordTrayOffset(false, 40, 164), 164);
  assert.equal(getWordTrayOffset(true, -40, 164), 0);
});
