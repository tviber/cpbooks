export const cardExamples = [
  {
    version: 1, engine: 'range-add/min-weight-sum', title: '区间加法与最小值的权重和',
    values: [1, 1, 1, 2, 2, 2], weights: [1, 2, 3, 4, 5, 6],
    ops: [{ range: [1, 3], add: 1 }, { range: [1, 3], add: 1 }],
    predict: { beforeOp: 1 },
  },
  {
    version: 1, engine: 'dijkstra', title: 'Dijkstra：绕路反而更近',
    nodes: ['A', 'B', 'C', 'D'], source: 1, target: 3,
    edges: [[1, 2, 7], [1, 4, 1], [4, 2, 2], [2, 3, 1], [4, 3, 6]],
  },
  {
    version: 1, engine: 'subarray-min-sum', title: '子区间最小值之和',
    values: [3, 1, 4, 2, 5, 3, 6, 2], range: [1, 8],
  },
];

export const CARD_SYSTEM_PROMPT = [
  '根据主题生成一张算法演示卡。只输出一个 JSON 对象，不输出解释、代码、Markdown、图形、答案或计算过程。只能使用下列模板之一，不得增加字段。',
  '标题 1 至 32 字。所有索引从 1 开始，数值均为整数。使用简短中文。保留用户给出的数据和区间；没有给定数据时才设计小例子。',
  JSON.stringify(cardExamples[0]),
  'values 和 weights 等长（1 至 12 项）。values 和 add 取 -999 至 999，weights 取 0 至 999。ops 共 1 至 12 步，range 为合法闭区间。predict 可省略；beforeOp 为操作序号，不要写题干，程序会就该步后的根节点出题。',
  JSON.stringify(cardExamples[1]),
  '无向图，2 至 8 个互异节点名（各 1 至 4 个中英文字符或数字），1 至 12 条边 [起点序号,终点序号,边权]，边权 0 至 999，无自环或重复边。source 和 target 为不同节点的序号。',
  JSON.stringify(cardExamples[2]),
  '查询区间内所有非空连续子区间的最小值之和（单调栈、前缀和、RMQ）选 subarray-min-sum，不是区间加法或单次求最小值。values 为 1 至 12 个 -999 至 999 的整数；range 是初始查询闭区间 [l,r]，1 ≤ l ≤ r ≤ 数组长度，未指定时选全段。',
  '主题或指定输入超出以上模板时，只输出 {"version":1,"engine":"unsupported"}，不要替换问题、截断数组或伪造答案。',
].join('\n');

function check(ok, message = '卡片格式不正确。') {
  if (!ok) throw new Error(message);
}

function record(object, fields) {
  check(object && Object.getPrototypeOf(object) === Object.prototype &&
    Object.keys(object).every(key => fields.includes(key)), '卡片含有不支持的字段。');
}

function list(value, min, max = min) {
  check(Array.isArray(value) && value.length >= min && value.length <= max, '卡片数组长度不正确。');
  return Array.from(value);
}

function integer(value, min, max) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, '卡片数值或下标超出范围。');
  return value;
}

function shortText(value, max) {
  check(typeof value === 'string' && value.trim() && value.length <= max && !/[<>\p{Cc}\p{Cf}]/u.test(value),
    '请使用简短的纯文本。');
  return value.trim();
}

function arrayValues(input) {
  return list(input.values, 1, 12).map(v => integer(v, -999, 999));
}

function interval(range, n) {
  const [l, r] = list(range, 2);
  return [integer(l, 1, n), integer(r, l, n)];
}

function minima(input) {
  record(input, ['version', 'engine', 'title', 'values', 'range']);
  const values = arrayValues(input);
  return { values, range: interval(input.range, values.length) };
}

function tree(input) {
  record(input, ['version', 'engine', 'title', 'values', 'weights', 'ops', 'predict']);
  const values = arrayValues(input);
  const weights = list(input.weights, values.length).map(w => integer(w, 0, 999));
  const ops = list(input.ops, 1, 12).map(op => {
    record(op, ['range', 'add']);
    return { range: interval(op.range, values.length), add: integer(op.add, -999, 999) };
  });
  const recipe = { values, weights, ops };
  if (input.predict !== undefined) {
    record(input.predict, ['beforeOp', 'ask']);
    // Old cards could supply a question unrelated to the answer. Validate but never display it.
    if ('ask' in input.predict) shortText(input.predict.ask, 100);
    recipe.predict = { beforeOp: integer(input.predict.beforeOp, 1, ops.length) };
  }
  return recipe;
}

function graph(input) {
  record(input, ['version', 'engine', 'title', 'nodes', 'edges', 'source', 'target']);
  const nodes = list(input.nodes, 2, 8).map(v => shortText(v, 4));
  check(nodes.every(name => /^[\p{Script=Han}A-Za-z0-9]+$/u.test(name)) && new Set(nodes).size === nodes.length,
    '节点名称不合法或重复。');
  const index = n => integer(n, 1, nodes.length);
  const pairs = new Set();
  const edges = list(input.edges, 1, 12).map(edge => {
    const [a, b, weight] = list(edge, 3);
    const pair = [index(a), index(b)].sort().join(':');
    check(a !== b && !pairs.has(pair), '图中不能有自环或重复边。');
    pairs.add(pair);
    return [a, b, integer(weight, 0, 999)];
  });
  check(input.source !== input.target, '起点和终点不能相同。');
  return { nodes, edges, source: index(input.source), target: index(input.target) };
}

const engines = new Map([
  ['range-add/min-weight-sum', { parse: tree, title: '区间加法与最小值的权重和' }],
  ['dijkstra', { parse: graph, title: 'Dijkstra 最短路' }],
  ['subarray-min-sum', { parse: minima, title: '子区间最小值之和' }],
]);

export function validateCard(input) {
  check(input?.version === 1, '不支持这个卡片版本。');
  const { engine } = input;
  const template = engines.get(engine);
  check(template, '不支持这个算法。');
  const title = input.title === undefined ? template.title : shortText(input.title, 32);
  return { version: 1, engine, title, ...template.parse(input) };
}

// JSON.parse silently accepts repeated keys and keeps only the last value.
function parseJson(text) {
  const json = JSON.parse(text);
  const keys = [];
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}:]/g)) {
    if (token === '{') keys.push(new Set());
    else if (token === '}') keys.pop();
    else if (token === ':') {
      const scope = keys.at(-1);
      check(!scope.has(scope.key), '卡片含有重复字段。');
      scope.add(scope.key);
    } else if (keys.length) keys.at(-1).key = JSON.parse(token);
  }
  return json;
}

// Only peel whole envelopes. Never search for a valid-looking subtree in invalid JSON.
function unwrap(text) {
  const fenced = /^[^`{}[\]]*```(?:json)?([^`]+)```[^`{}[\]]*$/i.exec(text);
  if (fenced) return fenced[1];
  try { return parseJson(text); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  if (/^\{\s*\{/.test(text) && /\}\s*\}$/.test(text)) return text.slice(1, -1);
  if (/^"(?:version|engine|title|values|range|weights|ops|predict|nodes|edges|source|target)"\s*:/.test(text)) {
    return '{' + text + '}';
  }
  const object = /^[^`{}[\]"]*(\{[\s\S]*\})[^`{}[\]"]*$/.exec(text);
  if (object && object[1] !== text) return object[1];
  throw new Error('模型没有返回单张有效的 JSON 卡片。');
}

export function parseCardResponse(raw) {
  let value = raw;
  for (let depth = 0; depth < 8; depth++) {
    if (typeof value === 'string') {
      check(value.length <= 16384, '模型回复过长。');
      value = unwrap(value.trim());
    } else if (Array.isArray(value) && value.length === 1) value = value[0];
    else if (value && Object.keys(value).length === 1 && ['card', 'data', 'recipe'].includes(Object.keys(value)[0])) {
      value = Object.values(value)[0];
    } else if (value?.version === 1 && value.engine === 'unsupported') {
      record(value, ['version', 'engine']);
      const error = new Error('这个问题超出了现有模板的范围。');
      error.code = 'unsupported_topic';
      throw error;
    } else return validateCard(value);
  }
  throw new Error('卡片嵌套过深。');
}
