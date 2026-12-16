import { createServer } from 'node:http';
import { once } from 'node:events';

export async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

export const key = 'sk-mock-cpbooks-only';
export const token = 'test-admin-token';
export const tree = {
  version: 1, engine: 'range-add/min-weight-sum', title: '两次区间加法',
  values: [1, 1, 1, 2, 2, 2], weights: [1, 2, 3, 4, 5, 6],
  ops: [{range: [1, 3], add: 1}, {range: [1, 3], add: 1}],
};
const graph = {
  version: 1, engine: 'dijkstra', title: '去车站的最短路',
  nodes: ['家', '公园', '车站'], source: 1, target: 3,
  edges: [[1, 2, 1], [2, 3, 2], [1, 3, 8]],
};

const json = JSON.stringify(tree);
export const replies = {
  '区间加法': json,
  '没有外括号': json.slice(1, -1),
  '多一层括号': '{' + json + '}',
  '带说明': '这是演示卡：\n' + json,
  '最短路': '演示如下：\n```json\n' + JSON.stringify({card: graph}) + '\n```',
  '兼容模式': JSON.stringify({data: [tree]}),
  '子数组最小值之和': JSON.stringify({card: {
    version: 1, engine: 'subarray-min-sum', title: '移动查询区间',
    values: [6, 4, 7, 2, 5, 3, 8], range: [2, 7],
  }}),
  '网络流': JSON.stringify({version: 1, engine: 'unsupported'}),
  '未知模板': JSON.stringify({version: 1, engine: 'another'}),
  '残缺回复': json.slice(0, -1),
};

// Exercise the actual SDK, HTTP, parser and UI. No interception of app requests.
export function fixture() {
  const state = { models: ['mini', 'pro', 'math'], calls: [], lists: 0 };
  state.server = createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, {'Content-Type': 'application/json'});
      res.end(JSON.stringify(data));
    };
    if (req.headers.authorization !== 'Bearer ' + key) return send(401, {});
    if (req.method === 'GET' && req.url === '/v1/models') {
      state.lists++;
      return send(200, {object: 'list', data: state.models.map(id => ({object: 'model', id}))});
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return send(404, {});
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    state.calls.push(body);
    const prompt = body.messages.find(m => m.role === 'user')?.content;
    const content = replies[prompt];
    if (!content) return send(400, {error: {message: 'Unknown prompt'}});
    if (prompt === '兼容模式' && body.response_format) {
      return send(400, {error: {message: 'Unsupported response_format'}});
    }
    send(200, {
      id: 'chatcmpl-test', object: 'chat.completion', created: 1780000000, model: body.model,
      choices: [{index: 0, message: {role: 'assistant', content}, finish_reason: 'stop'}],
      usage: {prompt_tokens: 10, completion_tokens: 30, total_tokens: 40},
    });
  });
  return state;
}
