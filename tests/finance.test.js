import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { assetBase, assetColour, BASES, hexToHsv, hsvToHex, parseHex, pieBase, pieColour, withColour, withoutColours } from "../src/lib/colours.js";
import * as f from "../src/lib/finance.js";
import { flags, labelRoom, labelSpot, layout, placeOf, planTotals, PLAIN_BOX, PLAIN_CHART, withBox } from "../src/lib/sankey.js";
import { guides, snap, step } from "../src/lib/snap.js";

const settings = (every = "monthly", day = 1, done = "2026-01-01") => ({
  default_currency: "GBP", check_in_every: every, check_in_day: day, setup_completed_on: done, pension_tab: true, mortgage_tab: true, loans_tab: true,
});
const account = (id, more = {}) => ({
  id, name: id, kind: "checking", currency: "GBP", archived: false, tracked: true, added_on: "2026-01-01", ...more,
});
const entry = (account_id, date, value = 0, paid_in = 0, withdrawn = 0) => ({ account_id, date, value, paid_in, withdrawn });
const vault = (more = {}) => ({ settings: settings(), accounts: [account("a")], categories: [], flows: [], entries: [], ...more });

test("amounts are read without rounding", () => {
  assert.equal(f.parseAmount("1,234.5"), 123450);
  assert.equal(f.parseAmount("-.5"), -50);
  assert.equal(f.parseAmount("19.99"), 1999);
  for (const bad of ["", "-", ".", "1.234", "abc", "1e5", null]) assert.equal(f.parseAmount(bad), null);
});

test("next check-in", () => {
  assert.equal(f.nextCheckIn(settings(), "2026-12-01"), "2027-01-01");
  assert.equal(f.nextCheckIn(settings("monthly", 31), "2026-01-31"), "2026-02-28");
  assert.equal(f.nextCheckIn(settings("quarterly", 5), "2026-01-05"), "2026-04-05");
  // 26 December 2026 is a Saturday.
  assert.equal(f.nextCheckIn(settings("weekly", 1), "2026-12-26"), "2026-12-28");
  assert.equal(f.nextCheckIn(settings("weekly", 6), "2026-12-26"), "2027-01-02");
});

test("an account's due date follows its entries", () => {
  const due = (...dates) => f.accountDue(vault({ entries: dates.map((d) => entry("a", d)) }), account("a"));
  assert.equal(due(), "2026-01-01");
  assert.equal(due("2026-01-01"), "2026-02-01");
  assert.equal(due("2026-01-28"), "2026-03-01", "a first entry just before a check-in covers it");
  assert.equal(due("2026-01-01", "2026-01-30"), "2026-03-01", "slightly early counts");
  assert.equal(due("2026-01-01", "2026-01-15"), "2026-02-01", "mid-month extra does not");
  assert.equal(due("2026-01-01", "2026-02-27"), "2026-03-01", "late counts for the one it was late for");
});

test("status goes from waiting to today to overdue", () => {
  const v = vault({ accounts: [account("a"), account("b")], entries: [entry("a", "2026-01-01"), entry("b", "2026-01-01")] });
  assert.deepEqual(f.checkInStatus(v, "2026-01-22"), { state: "waiting", days: 10, due: "2026-02-01", pending: [] });
  assert.equal(f.checkInStatus(v, "2026-02-01").state, "today");
  v.entries.push(entry("a", "2026-02-01"));
  assert.deepEqual(f.checkInStatus(v, "2026-02-04"), { state: "overdue", days: 3, due: "2026-02-01", pending: ["b"] });
  assert.equal(f.checkInStatus(vault({ accounts: [] }), "2026-01-01").state, "none");
});

test("withdrawals count as money back", () => {
  const r = f.returns([entry("a", "2026-01-01", 100000, 100000), entry("a", "2026-02-01", 90000, 0, 20000)]);
  assert.equal(r.gain, 10000);
  assert.equal(r.pct, 10);
  assert.equal(f.returns([entry("a", "2026-01-01", 500)]).pct, null);
  assert.equal(f.returns([]), null);
});

test("diversification carries values forward and leaves out debts", () => {
  const v = vault({
    accounts: [account("a"), account("s", { kind: "equities" }), account("l", { kind: "loan" })],
    entries: [entry("a", "2026-01-05", 100), entry("s", "2026-02-05", 300), entry("a", "2026-03-05", 50), entry("l", "2026-01-05", -999)],
  });
  const d = f.diversification(v, "2026-03-20");
  assert.deepEqual(d.rows.map((r) => r.total), [100, 400, 350]);
  assert.deepEqual(d.groups.map((g) => g.id), ["cash", "equities"]);
});

test("totals settle as the backend does", () => {
  const cases = JSON.parse(readFileSync(new URL("settle-cases.json", import.meta.url)));
  for (const { entries, paid_in } of cases) {
    const got = f.settle(entries.map(([date, paid_in, invested_total]) => ({ date, paid_in, invested_total }))).map((e) => e.paid_in);
    // The backend refuses what comes out negative here.
    if (paid_in) assert.deepEqual(got, paid_in);
    else assert.ok(got.some((p) => p < 0));
  }
});

test("chart ticks reach the largest value", () => {
  assert.deepEqual(f.ticksTo(1), [0, 0.5, 1]);
  assert.deepEqual(f.ticksTo(900), [0, 500, 1000]);
  assert.deepEqual(f.ticksTo(100, 25), [0, 25, 50, 75, 100]);
});

test("month plan and subscriptions", () => {
  const item = (name, amount, day, more = {}) => ({ name, amount, day, frequency: "monthly", month: 0, subscription: false, ...more });
  const items = [
    item("Rent", -800, 31), item("Pay", 2000, 25), item("Music", -10, 3, { subscription: true }),
    item("Cloud", -60, 9, { subscription: true, frequency: "annual", month: 4 }),
  ];
  assert.deepEqual(f.monthPlan(items, 2026, 2, 100).map((e) => [e.item.name, e.day, e.balance]), [["Music", 3, 90], ["Pay", 25, 2090], ["Rent", 28, 1290]]);
  assert.equal(f.monthPlan(items, 2026, 4).length, 4);
  assert.deepEqual(f.subscriptionCost(items), { monthly: 10, annual: 60, perYear: 180 });
});

test("a label that fits its room stays clear of its box", () => {
  const plan = { width: 600, height: 300 };
  const box = (side, x) => ({ x, y: 100, h: 20, side, box: PLAIN_BOX });
  const spot = (n, width) => labelSpot(n, plan, { size: 14, lines: 2, width });
  const right = box("right", 440), left = box("left", 160);
  assert.equal(spot(right, labelRoom(right, plan)).dx, 0);
  assert.equal(spot(left, labelRoom(left, plan)).dx, 0);
  assert.ok(spot(right, labelRoom(right, plan) + 5).dx < 0);
  assert.ok(spot(left, labelRoom(left, plan) + 5).dx > 0);
  assert.equal(labelRoom(box("above", 300), plan), Infinity);
});

test("sankey layout balances and stays in bounds", () => {
  const flow = (id, kind, account_id, amount, category_id = null, to_account_id = null) => ({ id, kind, account_id, amount, category_id, to_account_id });
  const v = vault({
    accounts: [account("a"), account("b"), account("c")],
    categories: [{ id: "pay", name: "Pay" }, { id: "rent", name: "Rent" }],
    flows: [flow("1", "income", "a", 1000, "pay"), flow("2", "spending", "a", 400, "rent"), flow("3", "transfer", "a", 300, null, "b"), flow("4", "transfer", "b", 100, null, "c")],
  });
  const l = layout(v, 800);
  const by = Object.fromEntries(l.nodes.map((n) => [n.id, n]));
  assert.deepEqual([by.pay.col, by.a.col, by.b.col, by.c.col, by.rent.col], [0, 1, 2, 3, 2]);
  const right = layout({ ...v, cashflow_chart: { ...PLAIN_CHART, ends: "right" } }, 800);
  assert.equal(right.nodes.find((n) => n.id === "rent").col, 3);
  for (const n of l.nodes) assert.ok(n.y >= 0 && n.y + n.h <= l.height && n.x >= 0 && n.x <= 800);
  assert.equal(planTotals(v).left, 600);
  assert.equal(layout(vault(), 800).links.length, 0);
  v.flows[1].amount = 900;
  assert.equal(planTotals(v).short[0].by, 200);
});

test("shortfalls and remainders are flagged on the diagram", () => {
  const flow = (id, kind, account_id, amount, category_id = null, to_account_id = null) => ({ id, kind, account_id, amount, category_id, to_account_id });
  const v = vault({
    accounts: [account("a"), account("b"), account("c"), account("d")],
    categories: [{ id: "pay", name: "Pay" }, { id: "rent", name: "Rent" }, { id: "food", name: "Food" }, { id: "trip", name: "Trip" }],
    flows: [
      flow("1", "income", "a", 1000, "pay"), flow("2", "spending", "a", 400, "rent"), flow("3", "transfer", "a", 300, null, "b"),
      flow("4", "spending", "b", 350, "food"), flow("5", "transfer", "a", 100, null, "c"), flow("6", "spending", "d", 80, "trip"),
    ],
  });
  const l = layout(v, 900);
  const by = Object.fromEntries(l.nodes.map((n) => [n.id, n]));
  // Paying out nothing is what savings are for, so c has no remainder.
  const flag = (kind, amount) => ({ kind, amount });
  assert.deepEqual(["a", "b", "c", "d", "pay", "rent"].map((id) => by[id].flag), [flag("Remainder", 200), flag("Shortfall", 50), undefined, flag("Shortfall", 80), undefined, undefined]);

  const labels = l.nodes.map((n) => labelSpot(n, l, { size: 14, lines: 2, width: 60 }).box);
  const marks = flags(l, labels, () => ({ width: 110, height: 22 }));
  assert.deepEqual(marks.map((m) => m.id).sort(), ["a", "b", "d"]);
  const mark = Object.fromEntries(marks.map((m) => [m.id, m]));
  // The gap is on the side that is lacking, below the bands there.
  assert.ok(mark.a.gap.x > by.a.x && mark.b.gap.x < by.b.x);
  const scale = by.a.h / 1000;
  assert.ok(Math.abs(mark.a.gap.y - Math.max(...l.links.filter((k) => k.from.id === "a").map((k) => k.y0 + k.amount * scale))) < 0.01);
  // Its label covers no other label, box or flag, and stays on the page.
  const boxes = [...labels, ...l.nodes.map((n) => ({ x: n.x, y: n.y, width: 14, height: n.h }))];
  for (const { label: m } of marks) {
    assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.width <= l.width && m.y + m.height <= l.height);
    for (const o of [...boxes, ...marks.map((x) => x.label).filter((x) => x !== m)]) {
      assert.ok(m.x >= o.x + o.width || o.x >= m.x + m.width || m.y >= o.y + o.height || o.y >= m.y + m.height);
    }
  }
  assert.deepEqual(planTotals(v).short.map((s) => [s.account.id, s.by]), [["b", 50], ["d", 80]]);
  // Once every pound has somewhere to go, there is nothing to flag.
  v.flows[1].amount = 600;
  v.flows[3].amount = 300;
  v.flows.pop();
  assert.ok(!layout(v, 900).nodes.some((n) => n.flag));
});

test("non-essential spending by category and month", () => {
  const cats = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `C${i}`, kind: "treat" }));
  const x = (date, category_id, amount) => ({ date, category_id, amount });
  const v = vault({
    categories: [{ id: "pay", name: "Pay", kind: "income" }, ...cats],
    expenses: [x("2025-01-05", "c0", 999), x("2026-03-02", "c1", 300), x("2026-05-01", "c0", 100), x("2026-05-20", "c1", 300)],
  });
  const month = f.spendingByCategory(v, "month", "2026-05-20");
  assert.equal(month.total, 400);
  assert.deepEqual(month.rows.map((r) => [r.name, r.amount, r.share, r.slot]), [["C1", 300, 0.75, 1], ["C0", 100, 0.25, 0]]);
  assert.equal(f.spendingByCategory(v, "year", "2026-05-20").total, 700);
  assert.equal(f.spendingByCategory(v, "all", "2026-05-20").total, 1699);
  assert.equal(f.periodStart("year", "2026-05-20"), "2025-06-01");
  assert.equal(f.periodStart("year", "2026-12-20"), "2026-01-01");

  const months = f.spendingByMonth(v, "2026-05-20");
  assert.equal(months.length, 12);
  assert.deepEqual(months.slice(-3).map((m) => m.total), [300, 0, 400]);
  assert.deepEqual(f.spendingByMonth({ ...v, expenses: [] }, "2026-05-20"), []);

  v.expenses = cats.map((c, i) => x("2026-05-01", c.id, 1000 - i));
  const many = f.spendingByCategory(v, "month", "2026-05-20").rows;
  assert.equal(many.length, 9);
  assert.equal(new Set(many.map((r) => r.slot)).size, 9);
  assert.equal(many.at(-1).name, "Other (2 more)");
});

test("chart colours can be changed one at a time", () => {
  const one = withColour([], "own-cash", "#111111");
  const two = withColour(withColour(one, "flow-in", "#222222"), "own-cash", "#333333");
  assert.deepEqual(two, [{ key: "flow-in", colour: "#222222" }, { key: "own-cash", colour: "#333333" }]);
  assert.deepEqual(withoutColours(two, ["own-cash", "own-funds"]), [{ key: "flow-in", colour: "#222222" }]);
  assert.equal(pieColour({ id: "c1", slot: 1 }), "var(--c-pie-c1, var(--g-savings))");
  assert.equal(pieColour({ id: "other", slot: "other" }), "var(--c-pie-other, var(--g-other))");
});

test("colours survive the picker's sliders", () => {
  for (const c of ["#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#0b7fc2", "#c08200", "#8b918d"]) {
    const back = hsvToHex(...hexToHsv(c));
    for (const i of [1, 3, 5]) assert.ok(Math.abs(parseInt(back.slice(i, i + 2), 16) - parseInt(c.slice(i, i + 2), 16)) <= 3, `${c} became ${back}`);
  }
  assert.equal(hsvToHex(300, 100, 80), "#cc00cc");
  assert.equal(parseHex(" CC00cc "), "#cc00cc");
  assert.equal(parseHex("#cc0"), null);
});

test("every chart colour on offer is used by the stylesheet", () => {
  const css = readFileSync(new URL("../src/app.css", import.meta.url), "utf8");
  for (const [id, base] of Object.entries(BASES)) assert.ok(css.includes(`var(--c-${id}, var(${base}))`), id);
  const slots = Array.from({ length: f.SLOTS }, (_, slot) => pieBase({ slot }));
  assert.equal(new Set(slots).size, f.SLOTS);
  const data = vault({ categories: [{ id: "own1", name: "Rainy day", kind: "asset" }] });
  const assets = f.assetCategories(data).map((c) => assetBase(data, c.id));
  for (const base of new Set([...Object.values(BASES), ...slots, ...assets, pieBase({ slot: "other" })])) {
    assert.equal(css.split(`${base}: #`).length, 3, `${base} in light and dark`);
  }
});

test("every key entry in the charts has a colour to start from", () => {
  const dir = new URL("../src/lib/", import.meta.url);
  const ids = readdirSync(dir).filter((n) => n.endsWith(".svelte")).flatMap((n) => [...readFileSync(new URL(n, dir), "utf8").matchAll(/<Key id="([\w-]+)"/g)].map((m) => m[1]));
  assert.ok(ids.length >= 10);
  for (const id of ids) assert.ok(BASES[id], id);
});

test("accounts follow their investment category", () => {
  const v = vault({
    accounts: [account("p", { kind: "pension" }), account("g", { kind: "metals", category_id: "own1" }), account("x", { kind: "crypto", category_id: "gone" })],
    categories: [{ id: "own1", name: "Rainy day", kind: "asset" }, { id: "crypto", name: "Coins", kind: "asset" }],
    entries: ["p", "g", "x"].map((id) => entry(id, "2026-03-01", 100)),
  });
  assert.deepEqual(v.accounts.map((a) => f.categoryOf(v, a)), ["funds", "own1", "crypto"]);
  assert.deepEqual(v.accounts.map((a) => f.typeLabel(v, a)), ["Pension", "Rainy day", "Coins"]);
  assert.equal(f.typeLabel(v, account("l", { kind: "loan" })), "Loan or mortgage");
  assert.deepEqual(f.assetCategories(v).slice(-3).map((c) => c.name), ["Property", "Rainy day", "Other"]);
  assert.deepEqual(f.diversification(v, "2026-03-20").groups.map((g) => g.name), ["Funds and pensions", "Coins", "Rainy day"]);
  assert.equal(assetColour(v, "own1"), "var(--c-own-own1, var(--g-own-1))");
});


test("older entries never count money twice", () => {
  const total = (date, invested_total) => ({ ...entry("a", date), invested_total });
  const s = f.settle([total("2026-12-01", 1000), total("2026-09-01", 500), entry("a", "2026-10-01", 0, 100), total("2026-11-01", 800)]);
  assert.deepEqual(s.map((e) => e.paid_in), [500, 100, 200, 200]);
  assert.deepEqual(s.map((e) => e.invested), [500, 600, 800, 1000]);
  assert.equal(f.settle([entry("a", "2026-01-01", 0, 300), total("2026-02-01", 200)])[1].paid_in, -100);
});

test("one row a month for past figures", () => {
  const list = [entry("a", "2026-02-03"), entry("a", "2026-02-20")];
  const rows = f.pastRows(list, "2026-03-10", 13);
  assert.equal(rows.length, 13);
  assert.deepEqual([rows[0].month, rows[0].date, rows[0].entry], ["2025-03", "2025-03-31", null]);
  assert.deepEqual(rows.slice(-2).map((r) => r.date), ["2026-02-20", "2026-03-10"]);
  assert.equal(rows.at(-2).entry, list[1]);
});

test("a pension or mortgage in the plan offers its tab", () => {
  const plan = (accounts, headings = [], on = {}) => f.tabOffers({
    settings: on, accounts: accounts.map(([name, kind]) => account(name, { kind })),
    categories: headings.map((name) => ({ id: name, name })), flows: headings.map((id) => ({ category_id: id })),
  });
  assert.deepEqual(plan([["Current", "checking"], ["Student loan", "loan"]], ["Groceries"]), []);
  assert.deepEqual(plan([["Retirement", "pension"], ["Home mortgage", "loan"]]), ["pension", "mortgage"]);
  assert.deepEqual(plan([["Current", "checking"]], ["State Pension", "Mortgage payment"]), ["pension", "mortgage"]);
  assert.deepEqual(plan([["My SIPP", "investment"]], ["Mortgage"], { pension_tab: true }), ["mortgage"]);
  assert.deepEqual(plan([["Current", "checking"], ["Van", "loan"]]), ["loans"]);
  assert.deepEqual(plan([["Current", "checking"]], ["Car finance", "Mortgage"]), ["mortgage", "loans"]);
  assert.deepEqual(plan([["Gossipp", "other"]]), []);
});

test("moved boxes stay where they were put, and line up", () => {
  const v = vault({
    accounts: [account("a"), account("b")],
    categories: [{ id: "pay", name: "Pay", kind: "income" }, { id: "rent", name: "Rent", kind: "expense" }, { id: "food", name: "Food", kind: "expense" }],
    flows: [
      { id: "1", kind: "income", account_id: "a", category_id: "pay", amount: 1000 },
      { id: "2", kind: "spending", account_id: "a", category_id: "rent", amount: 500 },
      { id: "3", kind: "transfer", account_id: "a", to_account_id: "b", amount: 300 },
      { id: "4", kind: "spending", account_id: "b", category_id: "food", amount: 200 },
    ],
  });
  const find = (l, id) => l.nodes.find((n) => n.id === id);
  const draw = (chart, width = 800) => layout({ ...v, cashflow_chart: chart }, width);
  // The chart that comes with every file changes nothing.
  assert.deepEqual(draw(PLAIN_CHART).links.map((l) => l.path), layout(v, 800).links.map((l) => l.path));

  const start = draw(PLAIN_CHART);
  const rent = find(start, "rent");
  const chart = withBox(PLAIN_CHART, "rent", { at: placeOf(rent, start.area, 400, 100) });
  const after = draw(chart);
  assert.ok(Math.abs(find(after, "rent").x - 400) < 0.1 && Math.abs(find(after, "rent").y - 100) < 0.1);
  assert.equal(find(after, "food").y, find(start, "food").y);
  assert.ok(after.links.find((l) => l.id === "2").path.includes(` ${find(after, "rent").x} `));

  // Dragged off the edge it stops there, at any size.
  assert.deepEqual(placeOf(rent, start.area, -500, 9999), [0, 10000]);
  const corner = draw(withBox(PLAIN_CHART, "rent", { at: [10000, 10000] }), 500);
  const n = find(corner, "rent");
  assert.ok(n.x + corner.nodeWidth <= corner.area.right + 0.01 && n.y + n.h <= corner.area.bottom + 0.01);

  const food = find(start, "food");
  assert.equal(snap(rent, start, food.x + 4, 60).x, food.x);
  assert.equal(snap(rent, start, food.x + 40, 60).x, food.x + 40);
  assert.equal(step({ ...rent, x: food.x - 10 }, start, "x", 20), food.x);
  assert.equal(guides(rent, start)[0].dots.length, 2);

  // Labels stay on the page, and a box put back to normal is forgotten.
  const label = labelSpot(rent, start, { size: 14, lines: 2, width: 80, dx: 999, dy: -999 });
  assert.ok(label.box.x + label.box.width <= 802 && label.box.y >= 0);
  assert.deepEqual(withBox(chart, "rent", PLAIN_BOX).boxes, []);
});

test("bands don't cross in a plan that can be drawn without it", () => {
  // Pay into two accounts, one of which feeds the other, and bills from both.
  const plan = (rows) => {
    const names = [...new Set(rows.flatMap(([kind, from, to]) => (kind === "income" ? [from] : kind === "spending" ? [to] : [])))];
    const accounts = [...new Set(rows.flatMap(([kind, from, to]) => (kind === "income" ? [to] : kind === "spending" ? [from] : [from, to])))];
    return vault({
      accounts: accounts.map((id) => account(id)),
      categories: names.map((id) => ({ id, name: id })),
      flows: rows.map(([kind, from, to, amount], i) => ({
        id: String(i), kind, amount,
        account_id: kind === "income" ? to : from,
        category_id: kind === "income" ? from : kind === "spending" ? to : null,
        to_account_id: kind === "transfer" ? to : null,
      })),
    });
  };
  const v = plan([
    ["income", "Salary", "Everyday", 3355], ["income", "Freelance", "Everyday", 180], ["income", "Partner", "Joint", 2050],
    ["transfer", "Everyday", "Joint", 1250], ["transfer", "Everyday", "Savings", 200], ["transfer", "Everyday", "ISA", 300], ["transfer", "Everyday", "Card", 300],
    ["spending", "Joint", "Mortgage", 1153], ["spending", "Joint", "Groceries", 620], ["spending", "Joint", "Childcare", 600], ["spending", "Joint", "Council Tax", 186],
    ["spending", "Everyday", "Car", 291], ["spending", "Everyday", "Transport", 140], ["spending", "Everyday", "Phone", 18],
  ]);
  for (const ends of ["near", "right"]) {
    const l = layout({ ...v, cashflow_chart: { ...PLAIN_CHART, ends } }, 1200);
    const scale = l.nodes[0].h / l.nodes[0].value;
    const parts = l.links.flatMap((k) => {
      const stops = [{ c: k.from.c, y: k.y0 }, ...k.via, { c: k.to.c, y: k.y1 }];
      return stops.slice(1).map((to, i) => ({ c: stops[i].c, y0: stops[i].y, y1: to.y, h: k.amount * scale }));
    });
    // Between two columns every band has the same shape, so ones that are
    // clear of each other at both ends are clear all the way.
    const above = (a, b) => a.y0 + a.h <= b.y0 + 0.01 && a.y1 + a.h <= b.y1 + 0.01;
    for (const a of parts) for (const b of parts) assert.ok(a === b || a.c !== b.c || above(a, b) || above(b, a), ends);
    // Nor do they go over a box, or boxes over each other.
    const items = [...l.nodes, ...l.links.flatMap((k) => k.via)];
    for (const a of items) for (const b of items) assert.ok(a === b || a.c !== b.c || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01);
    for (const n of l.nodes) assert.ok(n.y >= 0 && n.y + n.h <= l.height);
  }
});
