// Draws the mountain in the sidebar: contour lines and height tints in the
// manner of a walking map, seen from the side, with a footpath to a flag on top.
// Run `node tools/make-mountain.mjs` to rebuild public/mountain-*.svg. The
// mountain is invented; no real map data is used.
import { writeFileSync } from "node:fs";

// The ground is a plan, x across and y towards the viewer, in the drawing's units.
const W = 200, D = 170, H = 190, STEP = 2;
const FLOOR = 5, INTERVAL = 8, SLICE = 1;

// Ridges running down from the summit: [x, y, height] at each point.
const TOP = [100, 78, 124];
const ridges = [
  [TOP, [76, 72, 78], [60, 70, 60], [46, 74, 71], [30, 86, 38], [12, 98, 6]],
  [TOP, [120, 74, 88], [142, 72, 52], [160, 76, 45], [186, 92, 6]],
  [TOP, [90, 98, 80], [70, 120, 42], [56, 146, 6]],
  [TOP, [116, 98, 82], [134, 120, 40], [152, 146, 6]],
  [[46, 74, 71], [38, 104, 32], [26, 126, 6]],
  [[160, 76, 45], [172, 112, 18], [178, 128, 4]],
];
const wobble = (x, y) => 1.5 * Math.sin(x / 7 + y / 11) + 1.3 * Math.sin(y / 6 - x / 13) + 0.6 * Math.sin(x / 3.7 + y / 4.3);
function height(x, y) {
  // Low rounded ground that everything else stands on.
  let sum = Math.exp((30 - 25 * (((x - 100) / 90) ** 2 + ((y - 104) / 52) ** 2)) / 4);
  for (const r of ridges)
    for (let i = 0; i + 1 < r.length; i++) {
      const [ax, ay, ah] = r[i], [bx, by, bh] = r[i + 1];
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      const far = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
      sum += Math.exp((ah + t * (bh - ah) - 2.3 * far) / 4); // a soft maximum
    }
  const z = 4 * Math.log(sum + 1e-9);
  return z + wobble(x, y) * Math.min(1, Math.max(0, (TOP[2] - z) / 40));
}
const see = (x, y, z) => [x, 120 + y * 0.42 - z];

const nx = W / STEP + 1, ny = D / STEP + 1;
const edge = (i, j) => i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
const z = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => (edge(i, j) ? -99 : height(i * STEP, j * STEP))));

// Marching squares, keeping higher ground on one side, then joined into rings.
function rings(level) {
  const next = new Map();
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const up = c.map(([a, b]) => z[b][a] > level);
      const ins = [], outs = [];
      for (let k = 0; k < 4; k++) {
        const p = c[k], q = c[(k + 1) % 4];
        if (up[k] === up[(k + 1) % 4]) continue;
        const [m, n] = p[0] + p[1] < q[0] + q[1] ? [p, q] : [q, p];
        const t = (level - z[m[1]][m[0]]) / (z[n[1]][n[0]] - z[m[1]][m[0]]);
        const hit = { key: `${m},${n}`, p: [(m[0] + (n[0] - m[0]) * t) * STEP, (m[1] + (n[1] - m[1]) * t) * STEP] };
        (up[k] ? outs : ins).push(hit);
      }
      outs.forEach((o, k) => next.set(o.key, { p: o.p, to: ins[k].key }));
    }
  const found = [];
  while (next.size) {
    let key = next.keys().next().value;
    const ring = [];
    while (next.has(key)) {
      const { p, to } = next.get(key);
      next.delete(key);
      ring.push(p);
      key = to;
    }
    if (ring.length > 5) found.push(ring);
  }
  return found;
}

const n1 = (v) => String(Math.round(v * 10) / 10);
const xy = (p) => `${n1(p[0])} ${n1(p[1])}`;
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
function closed(points) {
  const p = points.filter((_, i) => i % 2 === 0);
  return `M${xy(mid(p.at(-1), p[0]))}${p.map((q, i) => `Q${xy(q)} ${xy(mid(q, p[(i + 1) % p.length]))}`).join("")}Z`;
}

// Drawn from the bottom up, so nearer ground hides what is behind it. The thin
// slices between the contours keep the slopes smooth.
const layers = [];
for (let k = 0, level = FLOOR; level < TOP[2]; level = FLOOR + ++k * SLICE) {
  const d = rings(level).map((r) => closed(r.map(([x, y]) => see(x, y, level)))).join("");
  if (d) layers.push({ d, tint: Math.min(4, Math.floor(level / 25)), line: k % (INTERVAL / SLICE) ? 0 : k % ((INTERVAL / SLICE) * 5) ? 0.5 : 1.1 });
}

// The footpath, as points on the plan, smoothed and then laid on the ground.
const way = [[112, 156], [98, 148], [78, 138], [68, 126], [78, 115], [96, 114], [118, 116], [127, 109], [116, 101], [100, 101], [90, 97], [95, 90], [105, 88], [106, 83], TOP];
const walk = [];
for (let i = 0; i + 1 < way.length; i++) {
  const [a, b, c, d] = [way[Math.max(0, i - 1)], way[i], way[i + 1], way[Math.min(way.length - 1, i + 2)]];
  for (let s = 0; s < 1; s += 0.1) {
    const at = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * s + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * s * s + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * s ** 3);
    walk.push(see(at(0), at(1), Math.max(FLOOR, height(at(0), at(1)))));
  }
}
const [fx, fy] = see(TOP[0], TOP[1], height(TOP[0], TOP[1]) - 4);
walk.push([fx, fy]);
const footpath = walk.map((p, i) => `${i ? "L" : "M"}${xy(p)}`).join("");

const trees = [[24, 108], [33, 118], [44, 124], [42, 136], [31, 104], [150, 134], [163, 122], [160, 110], [174, 114], [141, 138], [56, 142]]
  .sort((a, b) => a[1] - b[1])
  .map(([x, y]) => `M${xy(see(x, y, height(x, y) + 9))}l3.400 5.600h-1.900l2.700 3.800h-3.500v2.300h-1.400v-2.300h-3.500l2.700-3.800h-1.900z`).join("");

const COLOURS = {
  light: { tints: ["#d9e6c8", "#e6ebcb", "#f2e8c8", "#f0dab5", "#e8c7a0"], line: "#b06c35", path: "#14732d", halo: "#fffbe9", tree: "#4a874d", flag: "#d3312a", pole: "#1d1d1f" },
  dark: { tints: ["#25392b", "#313d2c", "#42412e", "#524530", "#665038"], line: "#c08a58", path: "#86e79c", halo: "#1f241f", tree: "#62a26b", flag: "#ff5a4e", pole: "#f5f5f7" },
};
for (const [name, c] of Object.entries(COLOURS)) {
  const ground = layers.map((l) => `<path d="${l.d}" fill="${c.tints[l.tint]}"${l.line ? ` stroke="${c.line}" stroke-width="${l.line}"` : ""}/>`).join("");
  writeFileSync(
    new URL(`../public/mountain-${name}.svg`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${ground}<path d="${trees}" fill="${c.tree}"/>` +
      `<g fill="none" stroke-linejoin="round"><path d="${footpath}" stroke="${c.halo}" stroke-width="4" opacity=".7"/><path d="${footpath}" stroke="${c.path}" stroke-width="2" stroke-dasharray="4.800 2.400"/></g>` +
      `<path d="M${xy([fx, fy])}v-24" stroke="${c.pole}" stroke-width="1.700" stroke-linecap="round"/><path d="M${xy([fx + 0.6, fy - 24])}l16 5.200-16 5.200z" fill="${c.flag}"/></svg>\n`,
  );
}
