import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assetColour, chartColours, withColour } from "../src/lib/colours.js";
import * as f from "../src/lib/finance.js";
import { layout, planTotals } from "../src/lib/sankey.js";

const settings = (every = "monthly", day = 1, done = "2026-01-01") => ({
  default_currency: "GBP", check_in_every: every, check_in_day: day, setup_completed_on: done, pension_tab: true, mortgage_tab: true, loans_tab: true,
});
const account = (id, more = {}) => ({
  id, name: id, kind: "checking", currency: "GBP", opening_balance: 0, archived: false, tracked: true, added_on: "2026-01-01", ...more,
});
const entry = (account_id, date, value = 0, paid_in = 0, withdrawn = 0) => ({ account_id, date, value, paid_in, withdrawn });
const vault = (more = {}) => ({ settings: settings(), accounts: [account("a")], categories: [], transactions: [], flows: [], entries: [], ...more });

test("amounts parse like the backend", () => {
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

test("values from the first prototype still count", () => {
  const v = vault({ accounts: [account("a", { opening_balance: 1000 })], transactions: [{ account_id: "a", date: "2026-01-02", amount: -300 }] });
  assert.equal(f.valueAt(v, v.accounts[0]), 700);
  v.entries.push(entry("a", "2026-02-01", 50));
  assert.equal(f.valueAt(v, v.accounts[0]), 50);
  assert.equal(f.valueAt(vault(), account("a")), null);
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

test("sankey layout balances and stays in bounds", () => {
  const flow = (id, kind, account_id, amount, category_id = null, to_account_id = null) => ({ id, kind, account_id, amount, category_id, to_account_id });
  const v = vault({
    accounts: [account("a"), account("b"), account("c")],
    categories: [{ id: "pay", name: "Pay" }, { id: "rent", name: "Rent" }],
    flows: [flow("1", "income", "a", 1000, "pay"), flow("2", "spending", "a", 400, "rent"), flow("3", "transfer", "a", 300, null, "b"), flow("4", "transfer", "b", 100, null, "c")],
  });
  const l = layout(v, 800);
  const by = Object.fromEntries(l.nodes.map((n) => [n.id, n]));
  assert.deepEqual([by.pay.col, by.a.col, by.b.col, by.c.col, by.rent.col], [0, 1, 2, 3, 3]);
  for (const n of l.nodes) assert.ok(n.y >= 0 && n.y + n.h <= l.height && n.x >= 0 && n.x <= 800);
  assert.equal(planTotals(v).left, 600);
  assert.equal(layout(vault(), 800).links.length, 0);
  v.flows[1].amount = 900;
  assert.equal(planTotals(v).short[0].by, 200);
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
  const cats = (n) => ({ settings: settings(), categories: [{ id: "g", name: "Rent", kind: "expense" }, ...Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `C${i}`, kind: "treat" }))] });
  const pie = (n) => chartColours(cats(n)).find((c) => c.chart === "Spending by category")?.items.map((i) => i.key);
  assert.equal(pie(0), undefined);
  assert.deepEqual(pie(2), ["pie-c0", "pie-c1"]);
  assert.equal(pie(9).at(-1), "pie-other");
  const keys = chartColours(cats(9)).flatMap((c) => c.items.map((i) => i.key));
  assert.equal(new Set(keys).size, keys.length);

  const one = withColour([], "own-cash", "#111111");
  const two = withColour(withColour(one, "flow-in", "#222222"), "own-cash", "#333333");
  assert.deepEqual(two, [{ key: "flow-in", colour: "#222222" }, { key: "own-cash", colour: "#333333" }]);
  assert.deepEqual(withColour(two, "own-cash", null), [{ key: "flow-in", colour: "#222222" }]);
});

test("every chart colour on offer is used by the stylesheet", () => {
  const css = readFileSync(new URL("../src/app.css", import.meta.url), "utf8");
  for (const { key, base } of chartColours({ settings: settings(), categories: [] }).flatMap((c) => c.items)) {
    // What you own sets its colours on each slice instead.
    if (!key.startsWith("own-")) assert.ok(css.includes(`var(--c-${key}, var(${base}))`), key);
    assert.equal(css.split(`${base}: #`).length, 3, `${base} in light and dark`);
  }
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

test("the backend has the same built-in investment categories", () => {
  const rust = readFileSync(new URL("../src-tauri/src/model.rs", import.meta.url), "utf8").match(/ASSET_CATEGORIES: [^=]*= &\[([^;]*)\];/)[1];
  assert.deepEqual([...rust.matchAll(/\("(.*?)", "(.*?)"\)/g)].map((m) => [m[1], m[2]]), f.GROUPS);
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
