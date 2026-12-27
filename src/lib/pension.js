// The sums behind the Pension tab. Everything is in today's money: growth is
// reduced by inflation, so £1 in 30 years here buys what £1 buys now.
// Percentages are in hundredths of a percent, money in pence.
import { valueAt } from "./finance.js";
import {
  addMonths, ANNUAL_ALLOWANCE, canTakePension, incomeTax, LUMP_SUM_ALLOWANCE, monthsBetween,
  QUALIFYING_FROM, QUALIFYING_TO, statePensionDate, TAPER_FROM,
} from "./uk.js";

/** Points added to or taken off growth for the high and low cases. */
export const SPREAD = 300;
/** In the order they are drawn, chosen so that neighbouring colours differ. */
export const ASSETS = [["shares", "Shares"], ["cash", "Cash"], ["property", "Property"], ["bonds", "Bonds"], ["other", "Other or not given"]];

/** A pot's value now: its account's latest entry, even if that is nothing, or
 *  the figure typed in. */
export function potValue(data, pot) {
  const a = pot.account_id && data.accounts.find((x) => x.id === pot.account_id);
  return Math.max(0, (a ? valueAt(data, a) : null) ?? pot.value);
}

/** State Pension counted in the forecast, a year. */
export const statePension = (p) => (p.state_weekly * 52 * p.state_share) / 10000;

/** What goes into a pot each month: { own, employer }. */
export function paidIn(pot, salary) {
  const pay = pot.paid_by === "band" ? Math.max(0, Math.min(salary, QUALIFYING_TO) - QUALIFYING_FROM) : salary;
  const each = (v) => (pot.paid_by === "amount" ? v : (pay * v) / 10000 / 12);
  return { own: each(pot.own), employer: each(pot.employer) };
}

/** Average of one of the funds' figures, weighted by their share of the pot. */
function average(pot, key) {
  const total = pot.funds.reduce((t, f) => t + f.share, 0);
  return total ? pot.funds.reduce((t, f) => t + f.share * f[key], 0) / total : 0;
}
export const potCharge = (pot) => average(pot, "charge");
export const potGrowth = (pot) => average(pot, "growth");

/** What the pots hold now: { total, charge (a year), parts: [{ id, name, value }] }. */
export function holdings(data, pension) {
  const sums = Object.fromEntries(ASSETS.map(([id]) => [id, 0]));
  let total = 0, charge = 0;
  for (const pot of pension.pots) {
    const value = potValue(data, pot);
    total += value;
    charge += (value * potCharge(pot)) / 10000;
    let rest = 10000;
    for (const [id] of ASSETS.slice(0, -1)) {
      const part = Math.min(rest, average(pot, id));
      sums[id] += (value * part) / 10000;
      rest -= part;
    }
    sums.other += (value * rest) / 10000;
  }
  return { total, charge, parts: ASSETS.map(([id, name]) => ({ id, name, value: sums[id] })).filter((p) => p.value > 0) };
}

const monthly = (growth, less) => ((1 + growth / 10000) / (1 + less / 10000)) ** (1 / 12);

/** Smallest x in [0, max] for which test(x) holds, given that larger ones do too. */
function search(max, test) {
  let lo = 0, hi = max;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (test(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Yearly amount to take from the pots so that, with other taxable income, it
 *  leaves `net` after tax. `free` is the share of each withdrawal not taxed. */
export function withdrawalFor(net, other, free, region) {
  const left = (w) => other + w - incomeTax(other + w * (1 - free), region);
  if (left(0) >= net) return 0;
  return search(net * 2.5, (w) => left(w) >= net);
}

/** One case, month by month. `shift` is added to every growth rate. */
function run(data, p, today, shift) {
  const { born } = p;
  // Whole months of age, so that birthdays fall on whole ages.
  const old = monthsBetween(born, today);
  const working = Math.max(0, p.retire_age * 12 - old);
  const age = (n) => (old + n) / 12;
  const points = [];
  const pots = p.pots.map((pot) => {
    const { own, employer } = paidIn(pot, p.salary);
    return {
      value: potValue(data, pot),
      paid: own + employer,
      up: monthly(potGrowth(pot) - potCharge(pot) + shift, p.inflation),
    };
  });
  const raise = monthly(p.pay_growth, p.inflation);
  const sum = () => pots.reduce((t, x) => t + x.value, 0);
  points.push({ age: age(0), value: sum() });
  for (let n = 1; n <= working; n++) {
    for (const x of pots) x.value = x.value * x.up + x.paid * raise ** (n - 1);
    if (n % 12 === 0 || n === working) points.push({ age: age(n), value: sum() });
  }

  const pot = sum();
  const lump = Math.min(pot / 4, LUMP_SUM_ALLOWANCE);
  const upfront = p.lump_first ? lump : 0;
  const free = p.lump_first || !pot ? 0 : lump / pot;
  const start = pot - upfront;
  if (upfront) points.push({ age: age(working), value: start });

  // Income that doesn't come from the pots, a year, in each month retired.
  const stateFrom = monthsBetween(born, statePensionDate(born)) - old;
  const otherFrom = p.other_from_age * 12 - old;
  const months = Math.max(0, p.last_age * 12 - old - working);
  const state = (i) => (working + i >= stateFrom ? statePension(p) : 0);
  const other = (i) => (working + i >= otherFrom ? p.other_income : 0);
  const fixed = Array.from({ length: months }, (_, i) => state(i) + other(i));
  const up = monthly(p.later_growth + shift, p.inflation);

  /** Pay out `net` a year after tax: the month the money ran out, if it did. */
  const spend = (net, record) => {
    const need = new Map();
    let value = start;
    for (let i = 0; i < months; i++) {
      if (!need.has(fixed[i])) need.set(fixed[i], withdrawalFor(net, fixed[i], free, p.tax_region) / 12);
      value -= need.get(fixed[i]);
      if (value < -0.5) {
        record?.push({ age: age(working + i), value: 0 });
        return working + i;
      }
      value *= up;
      if (record && ((i + 1) % 12 === 0 || i === months - 1)) record.push({ age: age(working + i + 1), value: Math.max(0, value) });
    }
    return null;
  };
  // The most that can be paid every year until the last age.
  const most = start + Math.max(0, ...fixed);
  const level = months ? search(most, (net) => spend(net) !== null) : 0;
  // Just under the limit, so the last payment is covered.
  const net = p.target_income || Math.max(0, level * 0.99999);
  const out = spend(net, points);
  // Where the income comes from, each time the mix changes.
  const phases = [];
  for (let i = 0; i < months && (out === null || working + i < out); i++) {
    if (i && fixed[i] === fixed[i - 1]) continue;
    const taken = withdrawalFor(net, fixed[i], free, p.tax_region);
    const tax = incomeTax(fixed[i] + taken * (1 - free), p.tax_region);
    phases.push({ age: age(working + i), taken, state: state(i), other: other(i), tax, net: fixed[i] + taken - tax });
  }
  return { points, pot, lump, upfront, level, net, phases, runsOutAt: out === null ? null : age(out) };
}

/** The whole forecast, or null until there is a date of birth to work from. */
export function forecast(data, pension, today) {
  const p = pension;
  if (!p?.born || p.born >= today || monthsBetween(p.born, today) >= p.last_age * 12) return null;
  const retire = addMonths(p.born, p.retire_age * 12);
  const [low, mid, high] = [-SPREAD, 0, SPREAD].map((s) => run(data, p, today, s));
  return { low, mid, high, retire, stateFrom: statePensionDate(p.born), warnings: warnings(p, retire, today) };
}

function warnings(p, retire, today) {
  const list = [];
  const paid = p.pots.map((pot) => paidIn(pot, p.salary));
  const own = paid.reduce((t, x) => t + x.own, 0) * 12;
  const all = own + paid.reduce((t, x) => t + x.employer, 0) * 12;
  if (all > ANNUAL_ALLOWANCE) list.push("allowance");
  else if (p.salary > TAPER_FROM && all > 10000_00) list.push("taper");
  if (own > Math.max(p.salary, 3600_00)) list.push("relief");
  if (!canTakePension(p.born, retire > today ? retire : today)) list.push("early");
  for (const pot of p.pots) {
    if (Math.abs(pot.funds.reduce((t, f) => t + f.share, 0) - 10000) > 1) list.push(`share:${pot.name}`);
    if (pot.funds.some((f) => f.shares + f.bonds + f.property + f.cash > 10000)) list.push(`mix:${pot.name}`);
  }
  return list;
}
