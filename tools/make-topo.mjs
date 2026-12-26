// Draws the background: an invented landscape as monochrome contour lines.
// Run `node tools/make-topo.mjs` to rebuild public/topo-*.svg. No real map
// data is used; the hills are a fixed list of bumps plus smooth noise.
import { writeFileSync } from "node:fs";

const W = 1600, H = 1000, STEP = 10, INTERVAL = 10;

let seed = 36;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

const hills = Array.from({ length: 26 }, () => ({
  x: rand() * W, y: rand() * H, h: 40 + rand() * 130,
  rx: 90 + rand() * 210, ry: 70 + rand() * 170, a: rand() * Math.PI,
}));
const lattice = Array.from({ length: 40 }, () => Array.from({ length: 40 }, rand));
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(x - i), v = s(y - j);
  const at = (a, b) => lattice[b % 40][a % 40];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
function height(x, y) {
  let z = 30 * noise(x / 160, y / 160) + 12 * noise(x / 60, y / 60);
  for (const k of hills) {
    const dx = x - k.x, dy = y - k.y, c = Math.cos(k.a), s = Math.sin(k.a);
    z += k.h * Math.exp(-(((dx * c + dy * s) / k.rx) ** 2) - ((dy * c - dx * s) / k.ry) ** 2);
  }
  return z;
}

const nx = W / STEP + 1, ny = H / STEP + 1;
const z = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => height(i * STEP, j * STEP)));

// Marching squares, then join the segments that share an end into long lines.
function contour(level) {
  const ends = new Map();
  const segs = [];
  const cross = (i, j, i2, j2) => {
    const a = z[j][i], b = z[j2][i2], t = (level - a) / (b - a);
    return { key: `${i},${j},${i2},${j2}`, p: [(i + (i2 - i) * t) * STEP, (j + (j2 - j) * t) * STEP] };
  };
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const up = [z[j][i], z[j][i + 1], z[j + 1][i + 1], z[j + 1][i]].map((v) => v > level);
      const hits = [];
      if (up[0] !== up[1]) hits.push(cross(i, j, i + 1, j));
      if (up[1] !== up[2]) hits.push(cross(i + 1, j, i + 1, j + 1));
      if (up[2] !== up[3]) hits.push(cross(i, j + 1, i + 1, j + 1));
      if (up[3] !== up[0]) hits.push(cross(i, j, i, j + 1));
      for (let k = 0; k + 1 < hits.length; k += 2) {
        const seg = { a: hits[k], b: hits[k + 1], used: false };
        segs.push(seg);
        for (const e of [seg.a, seg.b]) ends.set(e.key, [...(ends.get(e.key) ?? []), seg]);
      }
    }
  const lines = [];
  for (const first of segs) {
    if (first.used) continue;
    first.used = true;
    const line = [first.a, first.b];
    for (const grow of ["push", "unshift"])
      for (;;) {
        const tip = grow === "push" ? line.at(-1) : line[0];
        const next = ends.get(tip.key).find((s) => !s.used);
        if (!next) break;
        next.used = true;
        line[grow](next.a.key === tip.key ? next.b : next.a);
      }
    if (line.length > 6) lines.push(line.map((e) => e.p));
  }
  return lines;
}

// Smooth: quadratic curves through the midpoints, with whole-pixel coordinates.
function path(pts) {
  const r = Math.round;
  const mid = (a, b) => [r((a[0] + b[0]) / 2), r((a[1] + b[1]) / 2)];
  const thin = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
  let d = `M${r(thin[0][0])} ${r(thin[0][1])}`;
  for (let i = 1; i < thin.length - 1; i++) {
    const m = mid(thin[i], thin[i + 1]);
    d += `Q${r(thin[i][0])} ${r(thin[i][1])} ${m[0]} ${m[1]}`;
  }
  return `${d}L${r(thin.at(-1)[0])} ${r(thin.at(-1)[1])}`;
}

const top = Math.max(...z.flat());
let thin = "", thick = "", marks = "";
for (let level = INTERVAL; level < top; level += INTERVAL)
  for (const line of contour(level)) {
    if (level % (INTERVAL * 5) === 0) {
      thick += path(line);
      if (line.length > 60) {
        const k = Math.floor(line.length / 2), [x, y] = line[k], [x2, y2] = line[k + 3];
        let deg = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
        if (Math.abs(deg) > 90) deg += 180;
        marks += `<text transform="translate(${Math.round(x)} ${Math.round(y)}) rotate(${Math.round(deg)})" dy="4">${level}</text>`;
      }
    } else thin += path(line);
  }

for (const [name, ink, paper] of [["light", "#59625c", "#f3f2ea"], ["dark", "#a9b8b0", "#141a18"]])
  writeFileSync(
    new URL(`../public/topo-${name}.svg`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="${ink}"><path stroke-width=".7" opacity=".32" d="${thin}"/><path stroke-width="1.3" opacity=".42" d="${thick}"/></g><g font-family="sans-serif" font-size="11" text-anchor="middle" fill="${ink}" fill-opacity=".7" stroke="${paper}" stroke-width="5" paint-order="stroke">${marks}</g></svg>\n`,
  );
