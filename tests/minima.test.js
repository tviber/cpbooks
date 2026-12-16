import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCard, cardExamples, parseCardResponse, validateCard } from '../src/lessons/cards.js';
import { prepareMinima } from '../src/lessons/cards/minima.js';

const spec = {
  version: 1, engine: 'subarray-min-sum', values: [3, 1, 4, 2, 5, 3, 6, 2], range: [1, 8],
};

test('minima: full-array endpoint sums and two independently checked decompositions', () => {
  const table = prepareMinima(spec.values);
  assert.deepEqual(table.L.slice(1, 9), [3, 2, 6, 6, 11, 12, 18, 14]);
  assert.deepEqual(table.R.slice(1, 9), [10, 7, 14, 10, 13, 8, 8, 2]);
  assert.deepEqual(table.SL.slice(0, 9), [0, 3, 5, 11, 17, 28, 40, 58, 72]);
  assert.deepEqual(table.SR.slice(0, 9), [0, 10, 17, 31, 41, 54, 62, 70, 72]);
  const parts = ({ m, left, cross, right, total }) => [m, left, cross, right, total];
  assert.deepEqual(parts(table.query(1, 8)), [2, 3, 14, 55, 72]);
  assert.deepEqual(parts(table.query(4, 8)), [4, 0, 10, 31, 41]);
  assert.deepEqual(parts(prepareMinima([6, 4, 7, 2, 5, 3, 8]).query(1, 7)), [4, 29, 32, 25, 86]);
});

test('minima: enumerate every subarray by its position relative to the leftmost minimum', () => {
  function verify(values) {
    const table = prepareMinima(values);
    for (let l = 1; l <= values.length; l++) {
      for (let r = l; r <= values.length; r++) {
        const part = values.slice(l - 1, r);
        const m = l + part.indexOf(Math.min(...part));
        let left = 0, cross = 0, right = 0;
        for (let i = l; i <= r; i++) {
          for (let j = i; j <= r; j++) {
            const min = Math.min(...values.slice(i - 1, j));
            if (j < m) left += min;
            else if (i > m) right += min;
            else cross += min;
          }
        }
        const q = table.query(l, r);
        assert.deepEqual([q.l, q.r, q.m, q.left, q.cross, q.right, q.total],
          [l, r, m, left, cross, right, left + cross + right], values + ' [' + l + ',' + r + ']');
      }
    }
  }
  function extend(prefix) {
    if (prefix.length) verify(prefix);
    if (prefix.length < 5) for (const v of [-1, 0, 2]) extend([...prefix, v]);
  }
  extend([]);
  verify([999, 4, 3, 2, 1, -999, -999, 1, 2, 3, 4, 999]);
});

test('minima: parse a wrapped recipe, reject invalid intervals, answers and executable content', () => {
  const parsed = parseCardResponse('```json\n' + JSON.stringify({ card: spec }) + '\n```');
  assert.deepEqual(parsed, validateCard(spec));
  assert.ok(parsed.title);
  assert.equal(validateCard({ ...spec, values: [0], range: [1, 1] }).engine, spec.engine);
  for (const patch of [
    { range: undefined }, { total: 93 }, { html: '<svg/>' }, { formula: 'eval(x)' },
    ...[[2, 1], [0, 1], [1, 9], [1], [1, 2, 3], ['1', 5], [1, 2.5]].map(range => ({ range })),
    ...[[], Array(13).fill(1), [1.3], ['2'], [-1000], [1000]].map(values => ({ values, range: [1, 1] })),
  ]) assert.throws(() => parseCardResponse({ ...spec, ...patch }));
  assert.throws(() => parseCardResponse('{"version":1,"engine":"unsupported"}'), { code: 'unsupported_topic' });
});

test('a model cannot change the graded tree question to ask about a different interval', () => {
  const ask = '右半段的最小值和权重和是多少？';
  const { quiz } = buildCard({ ...cardExamples[0], predict: { beforeOp: 1, ask } });
  assert.doesNotMatch(quiz.ask, /右半段/);
  assert.match(quiz.ask, /全局|根节点|整个数组|全数组/);
  assert.equal(quiz.answer, '(2, 21)');
  assert.equal(quiz.choices.filter(v => v === quiz.answer).length, 1);
});
