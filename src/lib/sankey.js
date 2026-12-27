// Lays out the cashflow plan as a Sankey diagram: income sources on the left,
// accounts in the middle, spending on the right.

const NODE_W = 14;

export function layout(data, width, { minHeight = 320, sidePad = 150 } = {}) {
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
  if (!links.length) return { nodes: [], links: [], height: 0, width, nodeWidth: NODE_W };

  // Accounts sit one column after whatever feeds them. The backend refuses
  // circular transfers; the pass limit is only a backstop.
  const all = [...nodes.values()];
  const transfers = links.filter((l) => l.kind === "transfer");
  for (const n of all) if (n.type === "account") n.col = 1;
  for (let pass = 0, moved = true; moved && pass < all.length; pass++) {
    moved = false;
    for (const l of transfers) if (l.to.col <= l.from.col) (l.to.col = l.from.col + 1), (moved = true);
  }
  // Everything money stops at goes in the last column: spending, and accounts
  // that only receive. That keeps the bands from crossing them.
  const sinks = all.filter((n) => !n.out);
  const lastCol = Math.max(...all.filter((n) => n.out).map((n) => n.col)) + 1;
  for (const n of sinks) n.col = lastCol;

  const cols = Array.from({ length: lastCol + 1 }, (_, c) => all.filter((n) => n.col === c)).filter((c) => c.length);
  for (const n of all) n.value = Math.max(n.in, n.out);
  // Middle columns have their labels above the bar, so they need more room.
  const gapOf = (c) => (c > 0 && c < cols.length - 1 ? 44 : 26);
  const height = Math.max(minHeight, ...cols.map((col, c) => col.length * (gapOf(c) + 16) + 60));
  const top = cols.length > 2 ? 46 : 24;
  const scale = Math.min(
    ...cols.map((col, c) => (height - top - 24 - gapOf(c) * (col.length - 1)) / col.reduce((s, n) => s + n.value, 0)),
  );

  const place = (col) => {
    const gap = gapOf(cols.indexOf(col));
    const used = col.reduce((s, n) => s + n.h, 0) + gap * (col.length - 1);
    let y = Math.max(top, (height + top - 24 - used) / 2);
    for (const n of col) (n.y = y), (y += n.h + gap);
  };
  for (const n of all) n.h = Math.max(2, n.value * scale);
  for (const col of cols) col.sort((a, b) => b.value - a.value), place(col);

  // A few sweeps ordering each column by where its neighbours are.
  const middle = (n) => n.y + n.h / 2;
  const pull = (n, end, far) => {
    const ls = links.filter((l) => l[end] === n);
    const w = ls.reduce((s, l) => s + l.amount, 0);
    return w ? ls.reduce((s, l) => s + middle(l[far]) * l.amount, 0) / w : middle(n);
  };
  for (let sweep = 0; sweep < 4; sweep++) {
    const right = sweep % 2 === 0;
    for (const col of right ? cols : [...cols].reverse()) {
      const at = new Map(col.map((n) => [n, right ? pull(n, "to", "from") : pull(n, "from", "to")]));
      col.sort((a, b) => at.get(a) - at.get(b));
      place(col);
    }
  }

  cols.forEach((col, c) => {
    for (const n of col) {
      n.x = sidePad + (c / (cols.length - 1)) * (width - sidePad * 2 - NODE_W);
      n.side = c === 0 ? "left" : c === cols.length - 1 ? "right" : "top";
    }
  });

  // Stack the links on each side of a node in the order of their far ends.
  for (const n of all) {
    let y = n.y;
    for (const l of links.filter((l) => l.from === n).sort((a, b) => a.to.y - b.to.y)) (l.y0 = y + (l.amount * scale) / 2), (y += l.amount * scale);
    y = n.y;
    for (const l of links.filter((l) => l.to === n).sort((a, b) => a.from.y - b.from.y)) (l.y1 = y + (l.amount * scale) / 2), (y += l.amount * scale);
  }
  for (const l of links) {
    const x0 = l.from.x + NODE_W, x1 = l.to.x, mid = (x0 + x1) / 2;
    l.path = `M${x0} ${l.y0}C${mid} ${l.y0} ${mid} ${l.y1} ${x1} ${l.y1}`;
    l.width = Math.max(1, l.amount * scale);
  }
  return { nodes: all, links, height, width, nodeWidth: NODE_W };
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
  // Only accounts with income can be judged: others may be spending savings.
  const short = [...live.values()].filter((a) => a.in > 0 && a.out > a.in).map((a) => ({ account: a.account, by: a.out - a.in }));
  return { ...t, left: t.income - t.spending, short };
}
