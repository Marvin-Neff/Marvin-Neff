import assert from 'node:assert/strict';
import test from 'node:test';
import { streaks, toHundred } from './stats.mjs';

const days = (counts) => counts.map((count, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, count }));

test('longest and current streak', () => {
  const s = streaks(days([1, 2, 3, 0, 1, 1]));
  assert.deepEqual(s.longest, { length: 3, start: '2026-01-01', end: '2026-01-03' });
  assert.equal(s.current.length, 2);
});

test('an empty today keeps the streak, an empty yesterday ends it', () => {
  assert.equal(streaks(days([1, 1, 0])).current.length, 2);
  assert.equal(streaks(days([1, 1, 0, 0])).current.length, 0);
});

test('language squares add up to 100', () => {
  const out = toHundred([{ size: 1 }, { size: 1 }, { size: 1 }]);
  assert.equal(out.reduce((sum, e) => sum + e.squares, 0), 100);
  assert.deepEqual(toHundred([]), []);
});
