export interface Point {
  x: number;
  y: number;
}

/** Small deterministic hash so the same world always lays out the same way. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

/**
 * Fruchterman-Reingold force layout, fitted into a width x height box with
 * `pad` margin. Pure and deterministic for a given input.
 */
export function layoutGraph(
  ids: string[],
  edges: [string, string][],
  width = 800,
  height = 500,
  pad = 70,
): Record<string, Point> {
  const n = ids.length;
  if (n === 0) return {};
  if (n === 1) return { [ids[0]!]: { x: width / 2, y: height / 2 } };

  const pos = ids.map((id, i) => {
    const angle = (i / n) * Math.PI * 2 + hash(id) * 0.5;
    const r = Math.min(width, height) / 3;
    return { x: width / 2 + Math.cos(angle) * r, y: height / 2 + Math.sin(angle) * r };
  });
  const index = new Map(ids.map((id, i) => [id, i]));
  const links = edges
    .map(([a, b]) => [index.get(a), index.get(b)] as const)
    .filter((e): e is readonly [number, number] => e[0] !== undefined && e[1] !== undefined);

  const k = Math.sqrt((width * height) / n) * 0.7;
  let temp = width / 6;
  for (let iter = 0; iter < 320; iter++) {
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i]!.x - pos[j]!.x;
        const dy = pos[i]!.y - pos[j]!.y;
        const d = Math.max(0.01, Math.hypot(dx, dy));
        const f = (k * k) / d;
        disp[i]!.x += (dx / d) * f;
        disp[i]!.y += (dy / d) * f;
        disp[j]!.x -= (dx / d) * f;
        disp[j]!.y -= (dy / d) * f;
      }
    }
    for (const [a, b] of links) {
      const dx = pos[a]!.x - pos[b]!.x;
      const dy = pos[a]!.y - pos[b]!.y;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      const f = (d * d) / k;
      disp[a]!.x -= (dx / d) * f;
      disp[a]!.y -= (dy / d) * f;
      disp[b]!.x += (dx / d) * f;
      disp[b]!.y += (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      const p = pos[i]!;
      const d = disp[i]!;
      d.x += (width / 2 - p.x) * 0.05 * (k / 100);
      d.y += (height / 2 - p.y) * 0.05 * (k / 100);
      const len = Math.max(0.01, Math.hypot(d.x, d.y));
      p.x += (d.x / len) * Math.min(len, temp);
      p.y += (d.y / len) * Math.min(len, temp);
    }
    temp = Math.max(1, temp * 0.975);
  }

  // Fit into the box, preserving aspect ratio.
  const xs = pos.map((p) => p.x);
  const ys = pos.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(1, Math.max(...xs) - minX);
  const spanY = Math.max(1, Math.max(...ys) - minY);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const offX = (width - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  const out: Record<string, Point> = {};
  ids.forEach((id, i) => {
    out[id] = { x: offX + (pos[i]!.x - minX) * scale, y: offY + (pos[i]!.y - minY) * scale };
  });
  return out;
}
