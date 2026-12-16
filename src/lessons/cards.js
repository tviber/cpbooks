import { connects, dijkstraFrames, roadInk, routeTo } from './dijkstra.js';
import { validateCard } from './cards/recipe.js';
import { prepareMinima } from './cards/minima.js';
import { treeFrames } from './cards/tree.js';

export { cardExamples, CARD_SYSTEM_PROMPT, parseCardResponse, validateCard } from './cards/recipe.js';

const dist = d => Number.isFinite(d) ? String(d) : '∞';

function graphFrames({ nodes: names, edges, source, target }) {
  const stops = names.map((label, i) => {
    const angle = i * 2 * Math.PI / names.length;
    return { id: String(i + 1), label, x: 0.5 - 0.45 * Math.cos(angle), y: 0.5 - 0.45 * Math.sin(angle) };
  });
  const roads = edges.map(([a, b, minutes]) => ({ from: String(a), to: String(b), minutes }));
  const name = id => names[Number(id) - 1];
  return dijkstraFrames(stops, roads, String(source)).map(frame => {
    const { kind, from, to, distance, improved, proposed, old } = frame;
    let label = '初始状态', description = '起点 ' + name(source) + ' 的距离为 0，其他距离暂记为 ∞。';
    const route = kind === 'finish' ? routeTo(frame, String(target)) : null;
    if (kind === 'settle') {
      label = '确定 ' + name(from);
      description = name(from) + ' 是未确定的节点中距离最小的，最短距离为 ' + distance[from] + '。';
    } else if (kind === 'road') {
      label = name(from) + ' → ' + name(to);
      description = distance[from] + ' + ' + frame.minutes + ' = ' + proposed + (improved
        ? '，' + name(to) + ' 的距离从 ' + dist(old) + ' 更新为 ' + proposed + '。'
        : '，不小于 ' + dist(old) + '，保留原距离。');
    } else if (route) {
      label = '最短路';
      description = route.length ? route.map(name).join(' → ') + '，总长度为 ' + distance[target] + '。' : '从起点无法到达 ' + name(target) + '。';
    }
    return {
      label, description, result: dist(distance[target]),
      nodes: stops.map(stop => ({
        ...stop, value: dist(distance[stop.id]), stored: dist(distance[stop.id]), lazy: 0,
        active: frame.settled.includes(stop.id), written: Boolean(improved && to === stop.id),
      })),
      edges: roads.map(road => ({
        from: road.from, to: road.to, label: String(road.minutes),
        active: route ? roadInk(road, frame, route) === 'traced' : kind === 'road' && connects(road, from, to),
      })),
    };
  });
}

function prediction(spec, frames) {
  const tree = spec.engine !== 'dijkstra';
  const beforeFrame = tree ? spec.predict?.beforeOp ?? 1 : frames.findIndex(f => f.nodes[spec.target - 1].written);
  const index = beforeFrame < 0 ? frames.length - 1 : beforeFrame;
  const answer = frames[index].result;
  const ask = tree ? '执行「' + frames[index].label + '」后，根节点的最小值和权重和是多少？'
    : (beforeFrame < 0 ? '算法结束时，' : '检查边 ' + frames[index].label + ' 后，') + spec.nodes[spec.target - 1] + ' 的距离记录是多少？';
  const alternatives = tree
    ? [frames[index - 1].result, ...frames[index].nodes.map(n => n.value), '(0, 0)', '(1, 1)', '(2, 2)']
    : [frames[index - 1].result, ...frames[index].nodes.map(n => n.value), '0', '1', '2'];
  const choices = [...new Set(alternatives)].filter(v => v !== answer).slice(0, 2);
  choices.splice((index + answer.length) % 3, 0, answer);
  return { beforeFrame: index, ask, answer, choices };
}

export function buildCard(input) {
  const spec = validateCard(input);
  if (spec.engine === 'subarray-min-sum') return { spec, title: spec.title, minima: prepareMinima(spec.values) };
  const frames = spec.engine === 'dijkstra' ? graphFrames(spec) : treeFrames(spec);
  return { spec, title: spec.title, frames, quiz: prediction(spec, frames) };
}
