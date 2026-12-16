import { connects, mapDisplay } from '../lessons/dijkstra.js';

export const timeLabel = value => Number.isFinite(value) ? String(value) : '∞';

function frameTitle(frame, names) {
  if (frame.kind === 'start') return `从${names[frame.source]}出发`;
  if (frame.kind === 'settle') return `确定${names[frame.from]} · ${frame.distance[frame.from]} 分钟`;
  if (frame.kind === 'finish') return '最短路线已连成树';
  const destination = names[frame.to];
  if (frame.improved) return `${destination}　${timeLabel(frame.old)} → ${frame.proposed} 分钟`;
  if (frame.proposed === frame.old) return `到${destination}，两条路一样快`;
  return `${destination}保留 ${frame.old} 分钟`;
}

export function dijkstraView(lesson, display = mapDisplay(lesson)) {
  const { source, scenario, comparing } = lesson;
  const { frame, inspected, routes, route } = display;
  const { stops, roads } = scenario;
  const names = Object.fromEntries(stops.map(({ id, name }) => [id, name]));
  const subtitle = source === scenario.source ? scenario.lesson : `从${names[source]}出发，比较到各站的最短时间。`;
  const travelTimes = (route ?? []).slice(1).map((id, i) => roads.find(road => connects(road, route[i], id)).minutes);
  let message = '';
  if (inspected) {
    const known = Number.isFinite(frame.distance[inspected]);
    const status = frame.settled.includes(inspected) ? '最短' : '暂定';
    message = known ? route.map(id => names[id]).join(' → ') : `到${names[inspected]}的路线还未发现，站牌暂记 ∞。`;
    if (known && !comparing) message += `　·　${status} ${frame.distance[inspected]} 分钟${routes.length > 1 ? `（${routes.length} 条并列）` : ''}`;
  }
  return { names, message, travelTimes, subtitle, step: inspected ? '到'+names[inspected]+'的路线' : frameTitle(frame,names) };
}
