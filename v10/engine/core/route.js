import { hypot } from './math.js';

/**
 * Cheapest way from `start` to the first node where `isGoal(node)` is true. `neighbours(node, visit)` calls
 * visit(next, cost) for every node it can step to; its third argument, `trail`, maps each node to the one before it.
 * `ahead(node)` may guess the remaining cost, never too high.
 * Returns { nodes, cost } from start to goal, or null when there is no way.
 */
export function cheapest(start, isGoal, neighbours, ahead = () => 0) {
  const cost = new Map([[start, 0]]), back = new Map(), done = new Set(), heap = [];
  // A binary heap ordered by cost, then by age, so equal costs always leave in the same order.
  let age = 0;
  const before = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (item) => { let i = heap.push(item) - 1; while (i) { const up = (i - 1) >> 1; if (!before(item, heap[up])) break; heap[i] = heap[up]; i = up; } heap[i] = item; };
  const pop = () => {
    const top = heap[0], item = heap.pop();
    if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && before(heap[c + 1], heap[c])) c++; if (!before(heap[c], item)) break; heap[i] = heap[c]; i = c; } heap[i] = item; }
    return top;
  };
  push([ahead(start), age++, start]);
  while (heap.length) {
    const node = pop()[2];
    if (done.has(node)) continue; done.add(node);
    if (isGoal(node)) { const nodes = [node]; while (back.has(nodes.at(-1))) nodes.push(back.get(nodes.at(-1))); return { nodes: nodes.reverse(), cost: cost.get(node) }; }
    const spent = cost.get(node);
    neighbours(node, (next, step) => { const c = spent + step; if (c < (cost.get(next) ?? Infinity)) { cost.set(next, c); back.set(next, node); push([c + ahead(next), age++, next]); } }, back);
  }
  return null;
}

/** Distance in metres from a place to the straight line between two others. */
export function offLine(p, a, b) {
  const ex = b.x - a.x, ez = b.z - a.z, t = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return hypot(p.x - a.x - ex * t, p.z - a.z - ez * t);
}

/** Rounds the corners of a line by cutting them. The two ends stay, and so does any straight part. */
export function rounded(line, passes = 3) {
  for (let pass = 0; pass < passes; pass++) line = line.flatMap((p, i) => { const q = line[i + 1]; if (!q) return [p]; const mid = (t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }); return i ? [mid(0.25), mid(0.75)] : [p, mid(0.75)]; });
  return line;
}
