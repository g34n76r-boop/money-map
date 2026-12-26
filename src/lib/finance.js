// The sums and dates behind the screens. Pure functions with no UI, tested in
// tests/finance.test.js. Money is in whole minor units (pence); dates are
// YYYY-MM-DD strings.

/** Everything the app knows about each kind of account. */
export const KINDS = {
  checking: { label: "Current account", group: "cash", main: true },
  cash: { label: "Cash", group: "cash" },
  savings: { label: "Savings", group: "savings" },
  equities: { label: "Equities", group: "equities", returns: true },
  investment: { label: "Mixed fund", group: "funds", returns: true },
  pension: { label: "Pension", group: "funds", returns: true },
  bonds: { label: "Bonds", group: "bonds", returns: true },
  metals: { label: "Metals", group: "metals", returns: true },
  crypto: { label: "Crypto", group: "crypto", returns: true },
  property: { label: "Property", group: "property" },
  other: { label: "Other", group: "other" },
  credit: { label: "Credit card", debt: true },
  loan: { label: "Loan or mortgage", debt: true },
};

/** The built-in investment categories in stacking order, bottom to top. The
 *  colours are checked in this order. */
export const GROUPS = [
  ["cash", "Cash"],
  ["savings", "Savings"],
  ["equities", "Equities"],
  ["funds", "Funds and pensions"],
  ["bonds", "Bonds"],
  ["metals", "Metals"],
  ["crypto", "Crypto"],
  ["property", "Property"],
  ["other", "Other"],
];

/** Investment categories: the built-in ones, with any new names, then the
 *  user's own just before "Other". [{ id, name, builtIn }] */
export function assetCategories(data) {
  const saved = data.categories.filter((c) => c.kind === "asset");
  const builtIn = GROUPS.map(([id, name]) => ({ id, name: saved.find((c) => c.id === id)?.name ?? name, builtIn: true }));
  const own = saved.filter((c) => !GROUPS.some(([id]) => id === c.id)).map(({ id, name, slot }) => ({ id, name, slot, builtIn: false }));
  return [...builtIn.slice(0, -1), ...own, builtIn.at(-1)];
}

/** The id of an account's investment category: the chosen one, or its kind's. */
export const categoryOf = (data, account) =>
  (account.category_id && assetCategories(data).find((c) => c.id === account.category_id)?.id) || (KINDS[account.kind]?.group ?? "other");

/** What to call an account's type beside its name. The kind is usually the more
 *  exact of the two, but a category the user chose or renamed comes first. */
export function typeLabel(data, account) {
  const kind = KINDS[account.kind];
  if (!kind || kind.debt) return kind?.label;
  const name = assetCategories(data).find((c) => c.id === categoryOf(data, account)).name;
  const standard = GROUPS.find(([id]) => id === kind.group)[1];
  return account.category_id || kind.label === standard ? name : kind.label;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** A first guess at the kind from the account's name. */
export function guessKind(name) {
  const n = name.toLowerCase();
  const tests = [
    [/mortgage|loan/, "loan"],
    [/credit|amex|\bcard\b/, "credit"],
    [/pension|sipp/, "pension"],
    [/crypto|bitcoin|\bbtc\b|ethereum/, "crypto"],
    [/gold|silver|metal|bullion/, "metals"],
    [/bond|gilt/, "bonds"],
    [/saving|cash isa|premium/, "savings"],
    [/share|stock|equit|\bisa\b/, "equities"],
    [/fund|invest/, "investment"],
    [/house|flat|property/, "property"],
    [/\bcash\b|wallet/, "cash"],
  ];
  return tests.find(([re]) => re.test(n))?.[1] ?? "checking";
}

// ---- money -------------------------------------------------------------

/** What the user typed as minor units, or null. Same rules as the backend. */
export function parseAmount(s) {
  const m = /^([+-]?)(\d*)(?:\.(\d{0,2}))?$/.exec(String(s ?? "").replace(/[, ]/g, ""));
  if (!m || !(m[2] || m[3])) return null;
  const v = Number(m[2] || 0) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return v > 1e14 ? null : m[1] === "-" ? -v : v;
}

// ---- dates ---------------------------------------------------------------

const pad = (n) => String(n).padStart(2, "0");
const toUTC = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d, n) => fromUTC(toUTC(d) + n * 86400000);
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The first check-in date after `date`. Quarters start in January. */
export function nextCheckIn(settings, date) {
  const day = settings.check_in_day;
  if (settings.check_in_every === "weekly") {
    const today = new Date(toUTC(date)).getUTCDay() || 7;
    return addDays(date, ((day - today + 6) % 7) + 1);
  }
  let y = +date.slice(0, 4), m = +date.slice(5, 7);
  for (;;) {
    if (settings.check_in_every !== "quarterly" || m % 3 === 1) {
      const due = `${y}-${pad(m)}-${pad(Math.min(day, daysInMonth(y, m)))}`;
      if (due > date) return due;
    }
    if (++m > 12) (m = 1), y++;
  }
}

/** When this account next needs an entry. An entry made shortly before a
 *  check-in counts for that check-in. */
export function accountDue(data, account) {
  const s = data.settings;
  const grace = s.check_in_every === "weekly" ? 2 : 7;
  let due = account.added_on > s.setup_completed_on ? account.added_on : s.setup_completed_on;
  let first = true;
  for (const e of entriesFor(data, account.id)) {
    if (first || e.date >= due) {
      due = nextCheckIn(s, first ? addDays(e.date, grace) : e.date);
    } else if (daysBetween(e.date, due) <= grace) {
      due = nextCheckIn(s, due);
    }
    first = false;
  }
  return due;
}

/** For the data entry button: { state, days, due, pending }. `days` is how
 *  long until the next entry, or how long it is overdue. */
export function checkInStatus(data, today) {
  const dues = trackedAccounts(data).map((a) => [accountDue(data, a), a.id]);
  if (!dues.length) return { state: "none", days: 0, due: "", pending: [] };
  const due = dues.map(([d]) => d).sort()[0];
  const n = daysBetween(today, due);
  return {
    state: n < 0 ? "overdue" : n === 0 ? "today" : "waiting",
    days: Math.abs(n),
    due,
    pending: dues.filter(([d]) => d <= today).map(([, id]) => id),
  };
}

// ---- calculator tabs -------------------------------------------------------

/** Calculator tabs worth offering: the plan has a pension, a mortgage or
 *  another loan in it, by name or by type of account, and the tab isn't on yet.
 *  Mortgages use the same type as other loans, so those go by name. Student
 *  loans don't count, because what is repaid depends on pay. */
export function tabOffers(data) {
  const accounts = activeAccounts(data);
  const names = data.flows.map((f) => data.categories.find((c) => c.id === f.category_id)?.name ?? "").concat(accounts.map((a) => a.name));
  const otherLoan = (n) => !/mortgage|student/i.test(n);
  const found = {
    pension: accounts.some((a) => a.kind === "pension") || names.some((n) => /pension|\bsipp\b/i.test(n)),
    mortgage: names.some((n) => /mortgage/i.test(n)),
    loans: accounts.some((a) => a.kind === "loan" && otherLoan(a.name)) || names.some((n) => /\bloan|car finance|\bpcp\b|hire purchase/i.test(n) && otherLoan(n)),
  };
  return Object.keys(found).filter((t) => found[t] && !data.settings[`${t}_tab`]);
}

// ---- accounts ------------------------------------------------------------

export const activeAccounts = (data) => data.accounts.filter((a) => !a.archived);
export const trackedAccounts = (data) => activeAccounts(data).filter((a) => a.tracked);
export const isDebt = (account) => !!KINDS[account.kind]?.debt;

/** Oldest first (the backend keeps them sorted). */
export const entriesFor = (data, id) => data.entries.filter((e) => e.account_id === id);

/** Value at the end of `date` (or now). Accounts from the first prototype
 *  start from their opening balance and transactions. Null if unknown. */
export function valueAt(data, account, date = "9999-12-31") {
  const e = entriesFor(data, account.id).findLast((x) => x.date <= date);
  if (e) return e.value;
  const tx = data.transactions.filter((t) => t.account_id === account.id && t.date <= date);
  if (!tx.length && !account.opening_balance) return null;
  return tx.reduce((sum, t) => sum + t.amount, account.opening_balance);
}

/** Entries in date order with `paid_in` worked out for those that gave a total,
 *  and `invested`, the running total. The backend does the same on saving. */
export function settle(entries) {
  let invested = 0;
  return entries.toSorted((a, b) => (a.date < b.date ? -1 : 1)).map((e) => {
    const paid_in = e.invested_total == null ? e.paid_in : e.invested_total - invested;
    invested += paid_in;
    return { ...e, paid_in, invested };
  });
}

/** One row a month for filling in past figures, oldest first and ending this
 *  month: { month, date, entry }. A month with entries shows its last one;
 *  otherwise the date is the end of the month, or today. */
export function pastRows(entries, today, months) {
  const last = +today.slice(0, 4) * 12 + +today.slice(5, 7) - 1;
  return Array.from({ length: months }, (_, i) => {
    const n = last - months + 1 + i, y = Math.floor(n / 12), m = (n % 12) + 1;
    const month = `${y}-${pad(m)}`;
    const entry = entries.findLast((e) => e.date.startsWith(month)) ?? null;
    return { month, date: entry?.date ?? (n === last ? today : `${month}-${pad(daysInMonth(y, m))}`), entry };
  });
}

/** Return on a list of entries. Withdrawals count as money back:
 *  return = value + withdrawn - paid in, as a share of what was paid in. */
export function returns(entries) {
  if (!entries.length) return null;
  const sum = (k) => entries.reduce((t, e) => t + e[k], 0);
  const paidIn = sum("paid_in"), withdrawn = sum("withdrawn");
  const gain = entries.at(-1).value + withdrawn - paidIn;
  return { paidIn, withdrawn, gain, pct: paidIn > 0 ? (gain / paidIn) * 100 : null };
}

/** Month-end totals per group for the stacked chart, from the first record to
 *  the current month. Debts are left out. */
export function diversification(data, today) {
  const accounts = activeAccounts(data).filter((a) => !isDebt(a) && a.currency === data.settings.default_currency);
  const ids = new Set(accounts.map((a) => a.id));
  const first = [...data.entries, ...data.transactions]
    .filter((x) => ids.has(x.account_id))
    .map((x) => x.date.slice(0, 7))
    .sort()[0];
  const rows = [];
  if (!first) return { groups: [], rows };
  let [y, m] = first.split("-").map(Number);
  for (;;) {
    const month = `${y}-${pad(m)}`;
    if (month > today.slice(0, 7)) break;
    const values = {};
    for (const a of accounts) {
      const g = categoryOf(data, a);
      // An overdrawn account can't be a slice of a whole, so it counts as nil.
      values[g] = (values[g] ?? 0) + Math.max(0, valueAt(data, a, `${month}-31`) ?? 0);
    }
    rows.push({ month, values, total: Object.values(values).reduce((s, v) => s + v, 0) });
    if (++m > 12) (m = 1), y++;
  }
  return { groups: assetCategories(data).filter((c) => rows.some((r) => r.values[c.id] > 0)), rows };
}

// ---- schedule --------------------------------------------------------------

/** One month of an account's schedule in date order, with the running total. */
export function monthPlan(items, year, month, start = 0) {
  const last = daysInMonth(year, month);
  let balance = start;
  return items
    .filter((i) => i.frequency === "monthly" || i.month === month)
    .map((i) => ({ item: i, day: Math.min(i.day, last) }))
    .sort((a, b) => a.day - b.day || b.item.amount - a.item.amount)
    .map((e) => ({ ...e, balance: (balance += e.item.amount) }));
}

/** What subscriptions cost, whichever way they are billed. */
export function subscriptionCost(items) {
  const cost = { monthly: 0, annual: 0 };
  for (const i of items) if (i.subscription && i.amount < 0) cost[i.frequency] -= i.amount;
  return { ...cost, perYear: cost.monthly * 12 + cost.annual };
}

/** A round step giving about `n` ticks up to `max`. */
export function tickStep(max, n = 4) {
  const raw = max / n || 1, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].find((k) => k * p >= raw) * p;
}

// ---- non-essential spending --------------------------------------------------

/** Colours available for categories; any more are drawn together as "Other". */
export const SLOTS = 8;

const sumAmounts = (list) => list.reduce((t, x) => t + x.amount, 0);

/** First day of a period ending today: "month", "year" (12 months) or "all". */
export function periodStart(period, today) {
  if (period === "all") return "0000-00-00";
  if (period === "month") return `${today.slice(0, 7)}-01`;
  const m = +today.slice(0, 4) * 12 + +today.slice(5, 7) - 1 - 11;
  return `${Math.floor(m / 12)}-${pad((m % 12) + 1)}-01`;
}

/** Spending by category, largest first: [{ id, name, amount, share, slot }].
 *  A category keeps its colour slot from one period to the next, unless a
 *  larger one has already taken it. */
export function spendingByCategory(data, period, today) {
  const from = periodStart(period, today);
  const list = data.expenses.filter((x) => x.date >= from && x.date <= today);
  const total = sumAmounts(list);
  const treats = data.categories.filter((c) => c.kind === "treat");
  const rows = treats
    .map((c, i) => ({ id: c.id, name: c.name, want: (c.slot ?? i) % SLOTS, amount: sumAmounts(list.filter((x) => x.category_id === c.id)) }))
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const free = new Set(Array.from({ length: SLOTS }, (_, i) => i));
  const shown = rows.slice(0, SLOTS).map(({ want, ...r }) => {
    const slot = free.has(want) ? want : [...free][0];
    free.delete(slot);
    return { ...r, slot };
  });
  const rest = rows.slice(SLOTS);
  if (rest.length) shown.push({ id: "other", name: `Other (${rest.length} more)`, amount: sumAmounts(rest), slot: "other" });
  return { total, rows: shown.map((r) => ({ ...r, share: r.amount / total })) };
}

/** Total for each month from the first expense, at most 12, with quiet months
 *  as zero. The last one is the current month so far. */
export function spendingByMonth(data, today) {
  const first = data.expenses[0]?.date.slice(0, 7);
  if (!first || first > today.slice(0, 7)) return [];
  const start = periodStart("year", today).slice(0, 7);
  let [y, m] = (first > start ? first : start).split("-").map(Number);
  const out = [];
  for (;;) {
    const month = `${y}-${pad(m)}`;
    if (month > today.slice(0, 7)) return out;
    out.push({ month, total: sumAmounts(data.expenses.filter((x) => x.date.startsWith(month) && x.date <= today)) });
    if (++m > 12) (m = 1), y++;
  }
}
