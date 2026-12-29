// Puts the boxes of the cashflow diagram in an order that keeps its bands from
// crossing, then as level as they can be with what they join. A band that
// passes a column without stopping has a place of its own there, so it goes
// round the boxes instead of over them.

/** How badly two sets of bands cross: mostly how often, then how thickly. */
function crossings(pieces, at) {
  let sum = 0;
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i], b = pieces[j];
      if ((at.get(a.from) - at.get(b.from)) * (at.get(a.to) - at.get(b.to)) < 0) sum += 1 + Math.min(a.share, b.share);
    }
  }
  return sum;
}

/** Sorts each column in place. `pieces` join items in neighbouring columns. */
export function order(cols, pieces) {
  const at = new Map();
  const number = (col) => col.forEach((n, i) => at.set(n, i));
  const between = cols.slice(1).map((_, c) => pieces.filter((p) => p.from.c === c));
  const near = (c) => (c > 0 ? crossings(between[c - 1], at) : 0) + (c < between.length ? crossings(between[c], at) : 0);
  const total = () => between.reduce((s, ps) => s + crossings(ps, at), 0);
  cols.forEach(number);

  let best = cols.map((c) => [...c]);
  let least = total();
  const keep = () => {
    const now = total();
    if (now < least - 1e-9) (least = now), (best = cols.map((c) => [...c]));
  };
  const pull = (n, end, far) => {
    const mine = pieces.filter((p) => p[end] === n);
    const w = mine.reduce((s, p) => s + p.amount, 0);
    return w ? mine.reduce((s, p) => s + at.get(p[far]) * p.amount, 0) / w : at.get(n);
  };
  // Order each column by where its neighbours are, one way and then the other.
  for (let sweep = 0; sweep < 8 && least > 0; sweep++) {
    const right = sweep % 2 === 0;
    for (const col of right ? cols.slice(1) : cols.slice(0, -1).reverse()) {
      const want = new Map(col.map((n) => [n, right ? pull(n, "to", "from") : pull(n, "from", "to")]));
      col.sort((a, b) => want.get(a) - want.get(b));
      number(col);
    }
    keep();
  }
  cols.forEach((col, c) => (col.splice(0, col.length, ...best[c]), number(col)));

  // Then try each item in every place in its column.
  for (let pass = 0, better = true; better && least > 0 && pass < 6; pass++) {
    better = false;
    cols.forEach((col, c) => {
      for (const n of [...col]) {
        const from = col.indexOf(n);
        let to = from, low = near(c);
        const put = (i) => (col.splice(col.indexOf(n), 1), col.splice(i, 0, n), number(col));
        for (let i = 0; i < col.length; i++) {
          put(i);
          const now = near(c);
          if (now < low - 1e-9) (low = now), (to = i), (better = true);
        }
        put(to);
      }
    });
    least = total();
  }
}

/** Sets y on every item, as near as the column allows to a level run of bands.
 *  `gap(a, b)` is the space needed between two neighbours. */
export function level(cols, pieces, { top, bottom, gap }) {
  // Bands leave and arrive in the order of their far ends, so none cross there.
  for (const col of cols) {
    for (const n of col) {
      for (const [end, far, off] of [["from", "to", "off0"], ["to", "from", "off1"]]) {
        let y = 0;
        const other = (p) => cols[p[far].c].indexOf(p[far]);
        for (const p of pieces.filter((p) => p[end] === n).sort((a, b) => other(a) - other(b))) (p[off] = y), (y += p.h);
      }
    }
  }
  const settle = (col, want) => {
    // Neighbours that would overlap join a block, which goes to its average.
    const blocks = [];
    let start = 0;
    col.forEach((n, i) => {
      if (i) start += col[i - 1].h + gap(col[i - 1], n);
      let b = { items: [[n, start]], w: n.value, y: want.get(n) - start };
      while (blocks.length && blocks.at(-1).y > b.y) {
        const a = blocks.pop();
        b = { items: [...a.items, ...b.items], w: a.w + b.w, y: (a.y * a.w + b.y * b.w) / (a.w + b.w) };
      }
      blocks.push(b);
    });
    for (const b of blocks) for (const [n, off] of b.items) n.y = b.y + off;
    let low = bottom;
    for (let i = col.length - 1; i >= 0; i--) {
      col[i].y = Math.min(col[i].y, low - col[i].h);
      if (i) low = col[i].y - gap(col[i - 1], col[i]);
    }
    let high = top;
    col.forEach((n, i) => {
      n.y = Math.max(n.y, high);
      if (i < col.length - 1) high = n.y + n.h + gap(n, col[i + 1]);
    });
  };
  for (const col of cols) {
    const used = col.reduce((s, n, i) => s + n.h + (i ? gap(col[i - 1], n) : 0), 0);
    let y = (top + bottom - used) / 2;
    col.forEach((n, i) => ((y += i ? gap(col[i - 1], n) : 0), (n.y = y), (y += n.h)));
    settle(col, new Map(col.map((n) => [n, n.y])));
  }
  for (let sweep = 0; sweep < 24; sweep++) {
    // Look only ahead or behind on alternate sweeps, and both ways to finish.
    const ways = sweep > 19 ? ["to", "from"] : [sweep % 2 ? "from" : "to"];
    for (const col of sweep % 2 ? [...cols].reverse() : cols) {
      settle(col, new Map(col.map((n) => {
        let sum = 0, w = 0;
        for (const p of pieces) {
          if (p.to === n && ways.includes("to")) (sum += (p.from.y + p.off0 - p.off1) * p.amount), (w += p.amount);
          if (p.from === n && ways.includes("from")) (sum += (p.to.y + p.off1 - p.off0) * p.amount), (w += p.amount);
        }
        return [n, w ? sum / w : n.y];
      })));
    }
  }
}
