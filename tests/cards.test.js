import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCard, cardExamples, parseCardResponse, validateCard } from '../src/lessons/cards.js';

const [tree, graph] = cardExamples;
const raw = JSON.stringify(tree);

test('model replies: bare, fenced, wrapped, escaped, title omitted', () => {
  for (const text of [
    raw, raw.slice(1, -1), '{ ' + raw + ' }', '\ufeff' + raw, '这是演示卡：\n' + raw,
    '```json\n' + raw + '\n```', '结果：\n```JSON\n' + raw + '\n```\n完毕。',
    JSON.stringify(raw), JSON.stringify({ card: tree }), JSON.stringify({ data: { recipe: [tree] } }),
    tree, [tree],
  ]) assert.deepEqual(buildCard(parseCardResponse(text)), buildCard(tree));
  const { title, predict, ...bare } = tree;
  assert.ok(buildCard(parseCardResponse(JSON.stringify(bare))).title);
  const escaped = { ...tree, title: '区间 {1,2} 与 "标记"：[x]' };
  assert.deepEqual(parseCardResponse(JSON.stringify(escaped)), escaped);
});

test('model replies: reject ambiguous, malformed, oversized and executable output', () => {
  for (const text of [
    '', null, 3, undefined, true, '[]', 'x'.repeat(16385), '['.repeat(10) + raw + ']'.repeat(10),
    raw + '\n' + JSON.stringify(graph), raw + '\n{}', '结果：\n' + raw + '\n' + raw,
    [tree, graph], { card: tree, data: graph }, { version: 1, card: tree },
    '{"card":' + raw + ',"card":' + JSON.stringify(graph) + '}',
    raw.replace('"ops":', '"ops":[],"o\\u0070s":'),
    '```json\n' + raw + '\n```\n```json\n' + raw + '\n```',
    '() => ' + raw.replace('"version":1', '"version":alert(1)'),
    raw.slice(0, -1), raw.replace('"version":1', '"version":NaN'),
    raw.replace('"version":1', '"__proto__":{},"version":1'),
    { ...tree, title: '<img onerror=alert(1)>' }, { ...graph, script: 'fetch("/")' },
  ]) assert.throws(() => parseCardResponse(text));
});

test('reject wrong schema, invalid ranges, graph edges, types and excessive sizes', () => {
  for (const patch of [
    { version: '1' }, { engine: 'html' }, { values: [] }, { weights: [1, 2] }, { title: ' ' },
    { weights: tree.weights.map(() => -1) }, { ops: Array(13).fill(tree.ops[0]) },
    { values: Array(13).fill(1), weights: Array(13).fill(1) },
    { predict: { beforeOp: 0, ask: '？' } }, { predict: { beforeOp: 3, ask: '？' } },
    { predict: { beforeOp: 1, ask: 5 } }, { predict: null },
    ...[[0, 1], [3, 2], [2, 7], [3], [1, 2, 3], [1, '2']].map(range => ({ ops: [{ range, add: 1 }] })),
    ...['1', -1000, Infinity, NaN, null, 1.5].map(add => ({ ops: [{ range: [1, 1], add }] })),
  ]) assert.throws(() => validateCard({ ...tree, ...patch }));
  for (const patch of [
    { nodes: ['A', 'A'] }, { nodes: ['A', 'B', 'CCCCCC'] }, { source: 3 }, { target: 0 },
    { edges: [[1, 2, -1]] }, { edges: [[1, 2, 3], [2, 1, 2]] }, { edges: [[1, 1, 0]] },
    { edges: [[1, 2]] }, { edges: [[1, 7, 2]] }, { edges: [] },
  ]) assert.throws(() => validateCard({ ...graph, ...patch }));
});

test('weighted minima: equal values merge, lazy descendants are not written', () => {
  const { frames } = buildCard(tree);
  assert.deepEqual(frames.map(f => f.result), ['(1, 6)', '(2, 21)', '(2, 15)']);
  const left = frames[2].nodes.find(n => n.id === '1:3');
  assert.equal(left.lazy, 2);
  assert.deepEqual(frames[2].nodes.filter(n => n.written).map(n => n.id), ['1:6', '1:3']);
  const first = frames[2].nodes.find(n => n.id === '1:1');
  assert.equal(first.stored, '(1, 1)');
  assert.equal(first.value, '(3, 1)');
  assert.equal(first.active, false);
});

test('partial updates propagate tags to both children, including untouched sibling', () => {
  const last = buildCard({ ...tree, ops: [{ range: [1, 6], add: 3 }, { range: [1, 1], add: -1 }] }).frames.at(-1);
  const sibling = last.nodes.find(n => n.id === '4:6');
  assert.equal(sibling.lazy, 3);
  assert.equal(sibling.written, true);
  assert.equal(sibling.stored, '(5, 15)');
  assert.equal(last.result, '(3, 1)');
});

test('both decks: deterministic, stable geometry and one answer computed from the next frame', () => {
  for (const spec of [tree, graph, { ...tree, predict: { beforeOp: 2, ask: '根节点的值？' } }]) {
    const deck = buildCard(spec);
    assert.deepEqual(buildCard(spec), deck);
    const { frames, quiz } = deck;
    assert.equal(frames[quiz.beforeFrame].result, quiz.answer);
    assert.equal(quiz.choices.filter(c => c === quiz.answer).length, 1);
    assert.equal(new Set(quiz.choices).size, 3);
    const geometry = frame => frame.nodes.map(({ id, x, y }) => [id, x, y]);
    for (const frame of frames) assert.deepEqual(geometry(frame), geometry(frames[0]));
  }
});

test('Dijkstra: tentative distances, tie, zero cost and unreachable target', () => {
  const frames = buildCard(graph).frames;
  assert.equal(frames[6].result, '7');
  assert.equal(frames.at(-1).result, '4');
  assert.equal(frames.at(-1).edges.filter(e => e.active).length, 3);
  const run = edges => buildCard({ ...graph, edges }).frames.at(-1).result;
  assert.equal(run([[1, 2, 0], [2, 3, 1], [1, 3, 1]]), '1');
  assert.equal(run([[1, 2, 0], [2, 3, 0]]), '0');
  assert.equal(run([[1, 2, 0]]), '∞');
});

test('seeded range-add differential: every displayed interval agrees with brute force', () => {
  let seed = 91;
  const rand = n => (seed = seed * 16807 % 2147483647) % n;
  for (let size = 1; size <= 12; size++) {
    for (let trial = 0; trial < 16; trial++) {
      const values = Array.from({ length: size }, () => rand(9) - 4);
      const weights = values.map(() => rand(10));
      const ops = Array.from({ length: 12 }, () => ({
        range: [rand(size) + 1, rand(size) + 1].sort((a, b) => a - b), add: rand(9) - 4,
      }));
      const { frames } = buildCard({ ...tree, values, weights, ops });
      for (const [i, frame] of frames.entries()) {
        if (i) {
          const { range: [l, r], add } = ops[i - 1];
          for (let j = l - 1; j < r; j++) values[j] += add;
        }
        for (const node of frame.nodes) {
          const slice = values.slice(node.l - 1, node.r);
          const min = Math.min(...slice);
          const total = slice.reduce((sum, v, j) => sum + (v === min ? weights[node.l - 1 + j] : 0), 0);
          assert.equal(node.value, '(' + min + ', ' + total + ')');
          assert.equal(node.active, min === Math.min(...values));
          assert.ok(node.x >= 0 && node.x <= 1 && node.y >= 0 && node.y <= 1);
        }
      }
    }
  }
});

test('seeded undirected graphs agree with Floyd–Warshall, including disconnected pairs', () => {
  let seed = 127;
  const rand = n => (seed = seed * 16807 % 2147483647) % n;
  for (let count = 2; count <= 8; count++) {
    const nodes = Array.from({ length: count }, (_, i) => String(i + 1));
    const edges = [];
    const distances = nodes.map((_, i) => nodes.map((_, j) => i === j ? 0 : Infinity));
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        if (edges.length && (edges.length >= 12 || rand(2))) continue;
        const weight = rand(8);
        distances[i][j] = distances[j][i] = weight;
        edges.push([i + 1, j + 1, weight]);
      }
    }
    for (let k = 0; k < count; k++) {
      for (const row of distances) {
        for (let j = 0; j < count; j++) row[j] = Math.min(row[j], row[k] + distances[k][j]);
      }
    }
    for (let i = 0; i < count; i++) {
      const { frames } = buildCard({ ...graph, nodes, edges, source: i + 1, target: i ? 1 : 2 });
      assert.deepEqual(frames.at(-1).nodes.map(n => n.value), distances[i].map(d => isFinite(d) ? String(d) : '∞'));
    }
  }
});
