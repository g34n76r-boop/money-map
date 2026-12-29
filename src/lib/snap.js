// Lining boxes up while they are moved in the cashflow diagram, with the dotted
// guides that show it. Follows the chart editor in the Snakey add-in.

/** How close, in pixels, a dragged box must get before it snaps into line. */
const NEAR = 6;
/** Positions this close count as lined up. Saved positions are rounded. */
const SAME = 0.5;

const edges = (n) => [n.y, n.y + n.h / 2, n.y + n.h];
const others = (n, plan) => plan.nodes.filter((o) => o.id !== n.id);

/** The x or y positions that would line a box up with something. */
function targets(n, plan, axis) {
  if (axis === "x") return [...plan.columns, ...others(n, plan).map((o) => o.x)];
  return others(n, plan).flatMap(edges).flatMap((t) => [t, t - n.h / 2, t - n.h]);
}

/** A dragged position, pulled onto the nearest line-up within reach. */
export function snap(n, plan, x, y) {
  const pull = (v, axis) => targets(n, plan, axis).reduce((best, t) => (Math.abs(t - v) < Math.abs(best - v) ? t : best), v + NEAR + SAME);
  const settle = (v, axis) => {
    const t = pull(v, axis);
    return Math.abs(t - v) <= NEAR ? t : v;
  };
  return { x: settle(x, "x"), y: settle(y, "y") };
}

/** For arrow keys: stop at the first line-up on the way, so none is skipped. */
export function step(n, plan, axis, by) {
  const from = n[axis];
  const to = from + by;
  const between = targets(n, plan, axis).filter((t) => (by > 0 ? t > from + SAME && t < to : t < from - SAME && t > to));
  if (!between.length) return to;
  return by > 0 ? Math.min(...between) : Math.max(...between);
}

/** A line, and a dot on each box, for everything a box is in line with. */
export function guides(n, plan) {
  const half = plan.nodeWidth / 2;
  const rest = others(n, plan);
  const found = [];
  const column = rest.filter((o) => Math.abs(o.x - n.x) < SAME);
  if (column.length) {
    const all = [n, ...column];
    const x = n.x + half;
    found.push({
      x1: x, x2: x, y1: Math.min(...all.map((o) => o.y)) - 8, y2: Math.max(...all.map((o) => o.y + o.h)) + 8,
      dots: all.map((o) => [x, o.y + o.h / 2]),
    });
  }
  for (const y of edges(n)) {
    const row = rest.filter((o) => edges(o).some((t) => Math.abs(t - y) < SAME));
    if (!row.length) continue;
    const all = [n, ...row];
    found.push({
      x1: Math.min(...all.map((o) => o.x)) - 8, x2: Math.max(...all.map((o) => o.x)) + plan.nodeWidth + 8, y1: y, y2: y,
      dots: all.map((o) => [o.x + half, y]),
    });
  }
  return found;
}
