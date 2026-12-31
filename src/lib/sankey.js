// Lays out the cashflow plan as a Sankey diagram: income sources on the left,
// accounts in the middle, spending on the right. Boxes the user has moved go
// where they were put.

import { level, order } from "./arrange.js";

const NODE_W = 14;
/** Box positions are saved as parts of this many, so that they suit any size. */
export const PLACES = 10000;

/** How the diagram looks until it is adjusted. The same as in model.rs. */
export const PLAIN_CHART = { height: 0, ends: "near", links: "kind", values: "amount", label_size: 14, boxes: [] };
/** A box that hasn't been adjusted. */
export const PLAIN_BOX = { at: null, colour: "", label: "", dx: 0, dy: 0 };

export function layout(data, width, { minHeight = 320, sidePad = 150 } = {}) {
  const chart = data.cashflow_chart ?? PLAIN_CHART;
  const live = new Map(data.accounts.filter((a) => !a.archived).map((a) => [a.id, a]));
  const category = new Map(data.categories.map((c) => [c.id, c]));
  const nodes = new Map();
  const node = (id, make) => nodes.get(id) ?? (nodes.set(id, { id, in: 0, out: 0, col: 0, ...make() }), nodes.get(id));
  const accountNode = (id) => node(id, () => ({ type: "account", name: live.get(id).name, account: live.get(id) }));

  const links = [];
  for (const f of data.flows) {
    if (!live.has(f.account_id) || (f.to_account_id && !live.has(f.to_account_id))) continue;
    const a = accountNode(f.account_id);
    const other = f.to_account_id
      ? accountNode(f.to_account_id)
      : node(f.category_id, () => ({ type: f.kind, name: category.get(f.category_id)?.name ?? "Unnamed" }));
    const [from, to] = f.kind === "income" ? [other, a] : [a, other];
    from.out += f.amount;
    to.in += f.amount;
    links.push({ id: f.id, kind: f.kind, from, to, amount: f.amount });
  }
  // Accounts whose money in and out don't match. One that only receives is where
  // money is meant to stop, so nothing is left over.
  for (const n of nodes.values()) {
    if (n.type === "account" && n.out > n.in) n.flag = { kind: "Shortfall", amount: n.out - n.in };
    if (n.type === "account" && n.out && n.in > n.out) n.flag = { kind: "Remainder", amount: n.in - n.out };
  }
  if (!links.length) return { nodes: [], links: [], columns: [], total: 0, height: 0, width, nodeWidth: NODE_W };

  // Accounts sit one column after whatever feeds them. The backend refuses
  // circular transfers; the pass limit is only a backstop.
  const all = [...nodes.values()];
  const transfers = links.filter((l) => l.kind === "transfer");
  for (const n of all) if (n.type === "account") n.col = 1;
  for (let pass = 0, moved = true; moved && pass < all.length; pass++) {
    moved = false;
    for (const l of transfers) if (l.to.col <= l.from.col) (l.to.col = l.from.col + 1), (moved = true);
  }
  // Everything money stops at can go in the last column: spending, and accounts
  // that only receive. Unless the user asks for that, they go one column after
  // what feeds them, level with the next stage.
  const sinks = all.filter((n) => !n.out);
  const lastCol = Math.max(...all.filter((n) => n.out).map((n) => n.col)) + 1;
  const near = (n) => Math.max(...links.filter((l) => l.to === n).map((l) => l.from.col)) + 1;
  for (const n of sinks) n.col = chart.ends === "near" ? near(n) : lastCol;

  const cols = Array.from({ length: lastCol + 1 }, (_, c) => all.filter((n) => n.col === c)).filter((c) => c.length);
  cols.forEach((col, c) => col.forEach((n) => (n.c = c)));
  for (const n of all) n.value = Math.max(n.in, n.out);
  for (const col of cols) col.sort((a, b) => b.value - a.value);
  cols.forEach((col, c) => {
    for (const n of col) n.side = c === 0 ? "left" : !n.out || c === cols.length - 1 ? "right" : "above";
  });

  // Cut each band where it passes a column, with a place to pass through.
  const total = all.filter((n) => !n.in).reduce((s, n) => s + n.out, 0);
  const pieces = [];
  for (const l of links) {
    l.via = [];
    for (let c = l.from.c + 1; c < l.to.c; c++) {
      const v = { c, value: l.amount, passing: true };
      l.via.push(v);
      cols[c].push(v);
    }
    const stops = [l.from, ...l.via, l.to];
    stops.slice(1).forEach((to, i) => pieces.push({ from: stops[i], to, amount: l.amount, share: l.amount / total }));
  }
  order(cols, pieces);

  // Labels above a box, and beside one, need room.
  const gap = (a, b) => (b.side === "above" ? (a.passing ? 44 : 52) : a.passing && b.passing ? 6 : a.passing || b.passing ? 16 : 26);
  const gaps = (col) => col.reduce((s, n, i) => s + (i ? gap(col[i - 1], n) : 0), 0);
  const least = Math.max(...cols.map((col) => gaps(col) + 60 + 16 * col.filter((n) => !n.passing).length));
  const height = Math.max(minHeight, least);
  const top = cols.length > 2 ? 46 : 24;
  const foot = all.some((n) => n.flag) ? 32 : 24; // a flag's label can go under the last box
  const scale = Math.min(...cols.map((col) => (height - top - foot - gaps(col)) / col.reduce((s, n) => s + n.value, 0)));
  for (const n of cols.flat()) n.h = Math.max(n.passing ? 0 : 2, n.value * scale);
  for (const p of pieces) p.h = p.amount * scale;
  level(cols, pieces, { top, bottom: height - foot, gap });

  const columns = cols.map((_, c) => sidePad + (c / (cols.length - 1)) * (width - sidePad * 2 - NODE_W));
  for (const n of cols.flat()) n.x = columns[n.c];

  const area = { left: sidePad, right: width - sidePad, top, bottom: height - foot };
  const placed = new Map(chart.boxes.map((b) => [b.id, b]));
  for (const n of all) {
    n.box = placed.get(n.id) ?? PLAIN_BOX;
    const was = n.y;
    if (n.box.at) Object.assign(n, spotAt(n, area, n.box.at));
    n.moved = n.y - was;
  }
  for (const l of links) {
    // A passing band follows boxes that were moved, and stops going round a
    // column that is no longer between them.
    l.via.forEach((v, i) => {
      const part = (i + 1) / (l.via.length + 1);
      v.y = within(v.y + l.from.moved * (1 - part) + l.to.moved * part, area.top, area.bottom - v.h);
    });
    l.via = l.via.filter((v) => v.x >= l.from.x + NODE_W && v.x + NODE_W <= l.to.x);
  }

  // Stack the bands on each side of a box in the order of where they go next.
  const centre = (n) => n.y + n.h / 2;
  const next = (l) => l.via[0] ?? l.to;
  const last = (l) => l.via.at(-1) ?? l.from;
  for (const n of all) {
    let y = n.y;
    for (const l of links.filter((l) => l.from === n).sort((a, b) => centre(next(a)) - centre(next(b)))) (l.y0 = y), (y += l.amount * scale);
    y = n.y;
    for (const l of links.filter((l) => l.to === n).sort((a, b) => centre(last(a)) - centre(last(b)))) (l.y1 = y), (y += l.amount * scale);
  }
  for (const l of links) l.path = ribbon(l, l.amount * scale);
  return { nodes: all, links, columns, area, scale, total, least, height, width, nodeWidth: NODE_W };
}

/** The outline of a band. Drawn as an area, because a thick line bulges over its
 *  neighbours where it is steep. */
function ribbon(l, h) {
  const stops = [{ x: l.from.x, y: l.y0 }, ...l.via, { x: l.to.x, y: l.y1 }];
  const thick = Math.max(1, h);
  const top = [], back = [];
  stops.slice(1).forEach((b, i) => {
    const a = stops[i];
    const x0 = a.x + NODE_W, x1 = b.x, mid = (x0 + x1) / 2;
    top.push(`${i ? "L" : "M"}${x0} ${a.y}C${mid} ${a.y} ${mid} ${b.y} ${x1} ${b.y}`);
    back.unshift(`L${x1} ${b.y + thick}C${mid} ${b.y + thick} ${mid} ${a.y + thick} ${x0} ${a.y + thick}`);
  });
  return `${top.join("")}${back.join("")}Z`;
}

const within = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/** Where a saved position puts a box in this diagram. */
function spotAt(n, area, [px, py]) {
  return {
    x: area.left + (px / PLACES) * Math.max(0, area.right - NODE_W - area.left),
    y: area.top + (py / PLACES) * Math.max(0, area.bottom - n.h - area.top),
  };
}

/** The position to save for a box put at x and y, kept inside the diagram. */
export function placeOf(n, area, x, y) {
  const part = (v, lo, hi) => (hi > lo ? Math.round(((within(v, lo, hi) - lo) / (hi - lo)) * PLACES) : 0);
  return [part(x, area.left, area.right - NODE_W), part(y, area.top, area.bottom - n.h)];
}

/** How wide a label beside its box can be before it has to slide over the box. */
export function labelRoom(n, plan) {
  const side = n.box.label || n.side;
  return side === "left" ? n.x - 10 : side === "right" ? plan.width - n.x - NODE_W - 10 : Infinity;
}

/** Where a label goes: the baseline of its first line, and the box round it.
 *  It is kept inside the diagram; dx and dy are the move that is left. */
export function labelSpot(n, plan, { size, lines, width, dx = n.box.dx, dy = n.box.dy }) {
  const side = n.box.label || n.side;
  const line = size + 1;
  const extra = (lines - 1) * line;
  const mid = n.y + n.h / 2;
  const clear = n.flag ? 3 : 0; // of the outline
  const anchor = { left: "end", right: "start" }[side] ?? "middle";
  const x = side === "left" ? n.x - 8 : side === "right" ? n.x + NODE_W + 8 : n.x + NODE_W / 2;
  const y = side === "above" ? n.y - 7 - clear - extra : side === "below" ? n.y + n.h + size + 3 + clear : mid + (lines > 1 ? -size / 7 : size * 0.35);
  const before = { end: width, start: 0, middle: width / 2 }[anchor];
  const tx = within(x + dx, before + 2, plan.width - width + before - 2);
  const ty = within(y + dy, size + 2, plan.height - extra - 6);
  return { x: tx, y: ty, dx: tx - x, dy: ty - y, anchor, line, box: { x: tx - before - 3, y: ty - size, width: width + 6, height: size + extra + 5 } };
}

const GAP_W = 18;
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The space each band takes, as a row of small boxes. */
function bandBoxes(plan) {
  const STEPS = 16;
  return plan.links.flatMap((l) => {
    const stops = [{ x: l.from.x, y: l.y0 }, ...l.via, { x: l.to.x, y: l.y1 }];
    return stops.slice(1).flatMap((b, i) => {
      const a = stops[i], x0 = a.x + NODE_W, mid = (x0 + b.x) / 2;
      const at = (t) => ({ x: x0 * (1 - t) ** 3 + 3 * mid * t * (1 - t) + b.x * t ** 3, y: a.y + (b.y - a.y) * t * t * (3 - 2 * t) });
      return Array.from({ length: STEPS }, (_, k) => {
        const p = at(k / STEPS), q = at((k + 1) / STEPS);
        return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(q.x - p.x), height: Math.abs(q.y - p.y) + Math.max(1, l.amount * plan.scale) };
      });
    });
  });
}

/** Marks for accounts whose money in and out don't match, as the Snakey add-in
 *  draws them: an outline, a box where the money is missing (on the left when
 *  more goes out, on the right when some stays) and a label clear of `labels`,
 *  the boxes of the others. `size(n)` is the width and height of a flag's label. */
export function flags(plan, labels, size) {
  const taken = [...plan.nodes.map((n) => ({ x: n.x - 5, y: n.y - 5, width: NODE_W + 10, height: n.h + 10 })), ...labels];
  const flagged = plan.nodes.filter((n) => n.flag).map((n) => {
    const right = n.flag.kind === "Remainder";
    const height = Math.max(2, n.flag.amount * plan.scale);
    // Bands are stacked from the top of a box, so the space is at the bottom.
    return { n, right, gap: { x: right ? n.x + NODE_W : n.x - GAP_W, y: n.y + n.h - height, width: GAP_W, height } };
  });
  taken.push(...flagged.map((f) => f.gap));
  const bands = bandBoxes(plan);
  return flagged.map(({ n, right, gap }) => {
    const { width, height } = size(n);
    const mid = gap.y + gap.height / 2;
    const side = right ? gap.x + GAP_W + 4 : gap.x - 4 - width;
    // Under or over the gap: lined up with either end of it, or centred on the box.
    const ends = [gap.x, n.x + (NODE_W - width) / 2, gap.x + GAP_W - width];
    if (!right) ends.reverse();
    const tries = [{ x: side, y: mid - height / 2 }];
    for (let k = 1; k <= 6; k++) {
      const by = (height + 4) * k;
      tries.push({ x: side, y: mid - height / 2 + by }, { x: side, y: mid - height / 2 - by });
      for (const x of ends) tries.push({ x, y: gap.y + gap.height + 6 + by - height }, { x, y: gap.y - 2 - by });
    }
    const inside = tries.map((t) => ({ x: within(t.x, 2, plan.width - width - 2), y: within(t.y, 2, plan.height - height - 2), width, height }));
    const free = (list) => (t) => !list.some((b) => overlaps(t, b));
    const covered = (t) => taken.reduce((s, b) => s + (overlaps(t, b) ? (Math.min(t.x + width, b.x + b.width) - Math.max(t.x, b.x)) * (Math.min(t.y + height, b.y + b.height) - Math.max(t.y, b.y)) : 0), 0);
    // Clear of the bands as well if there is room close by, and in a crowded
    // diagram wherever it hides the least.
    const label = inside.slice(0, 17).find(free([...taken, ...bands])) ?? inside.find(free(taken)) ?? inside.reduce((best, t) => (covered(t) < covered(best) ? t : best));
    taken.push(label);
    const from = { x: right ? gap.x + GAP_W : gap.x, y: mid };
    const line = label === inside[0] ? null : { x1: from.x, y1: from.y, x2: within(from.x, label.x, label.x + width), y2: within(from.y, label.y, label.y + height) };
    return { id: n.id, outline: { x: n.x - 3, y: n.y - 3, width: NODE_W + 6, height: n.h + 6 }, gap, label, line };
  });
}

/** The chart with one box changed. A box with nothing changed isn't kept. */
export function withBox(chart, id, change) {
  const old = chart.boxes.find((b) => b.id === id) ?? { id, ...PLAIN_BOX };
  const box = { ...old, ...change };
  const rest = chart.boxes.filter((b) => b.id !== id);
  const plain = Object.keys(PLAIN_BOX).every((k) => box[k] === PLAIN_BOX[k]);
  return { ...chart, boxes: plain ? rest : [...rest, box] };
}

/** Monthly totals, and the accounts that pay out more than they receive. */
export function planTotals(data) {
  const live = new Map(data.accounts.filter((a) => !a.archived).map((a) => [a.id, { account: a, in: 0, out: 0 }]));
  const t = { income: 0, spending: 0, transfer: 0 };
  for (const f of data.flows) {
    const from = live.get(f.account_id);
    if (!from || (f.to_account_id && !live.has(f.to_account_id))) continue;
    t[f.kind] += f.amount;
    if (f.kind === "income") from.in += f.amount;
    else from.out += f.amount;
    if (f.to_account_id) live.get(f.to_account_id).in += f.amount;
  }
  const short = [...live.values()].filter((a) => a.out > a.in).map((a) => ({ account: a.account, by: a.out - a.in }));
  return { ...t, left: t.income - t.spending, short };
}
