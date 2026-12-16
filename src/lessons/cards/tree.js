function pull(node) {
  const [a, b] = node.children;
  node.min = Math.min(a.min, b.min);
  node.weight = (a.min === node.min ? a.weight : 0) + (b.min === node.min ? b.weight : 0);
}

function build(values, weights, l = 1, r = values.length, depth = 0) {
  const node = { id: l + ':' + r, l, r, depth, lazy: 0, children: [] };
  if (l === r) {
    node.min = values[l - 1];
    node.weight = weights[l - 1];
  } else {
    const mid = Math.floor((l + r) / 2);
    node.children = [build(values, weights, l, mid, depth + 1), build(values, weights, mid + 1, r, depth + 1)];
    pull(node);
  }
  return node;
}

function update(root, { range: [l, r], add }) {
  const written = new Set();
  function apply(node, delta) {
    node.min += delta;
    if (node.children.length) node.lazy += delta;
    written.add(node.id);
  }
  function visit(node) {
    if (node.r < l || r < node.l) return;
    if (l <= node.l && node.r <= r) return apply(node, add);
    if (node.lazy !== 0) {
      for (const child of node.children) apply(child, node.lazy);
      node.lazy = 0;
    }
    node.children.forEach(visit);
    pull(node);
    written.add(node.id);
  }
  visit(root);
  return written;
}

const pair = (min, weight) => '(' + min + ', ' + weight + ')';

export function treeFrames({ values, weights, ops }) {
  const root = build(values, weights);
  const height = Math.ceil(Math.log2(values.length));
  return [null, ...ops].map((op, step) => {
    const written = op ? update(root, op) : new Set();
    const nodes = [], edges = [];
    // Read inherited tags without pushing them: inspection must never change the next update.
    function snapshot(node, inherited) {
      const { id, l, r, depth, min, weight, lazy } = node;
      const active = min + inherited === root.min;
      nodes.push({
        id, l, r, depth, label: l === r ? String(l) : '[' + l + ', ' + r + ']',
        x: (l + r - 1) / (2 * values.length), y: depth / (height || 1),
        value: pair(min + inherited, weight), stored: pair(min, weight), lazy,
        active, written: written.has(id),
      });
      for (const child of node.children) {
        edges.push({ from: id, to: child.id, label: '', active: child.min + inherited + lazy === root.min });
        snapshot(child, inherited + lazy);
      }
    }
    snapshot(root, 0);
    const positions = nodes.filter(n => n.l === n.r && n.active).map(n => n.l);
    const label = op ? '[' + op.range.join(', ') + '] ' + (op.add >= 0 ? '+' : '') + op.add : '初始状态';
    return {
      label: step ? step + '. ' + label : label,
      description: '位置 ' + positions.join('、') + ' 取得最小值 ' + root.min + '，权重和为 ' + root.weight + '。',
      result: nodes[0].value, nodes, edges,
    };
  });
}
