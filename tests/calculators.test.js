import test from "node:test";
import assert from "node:assert/strict";
import { byYear, freeLoanAccounts, laterPayments, loanPlan, mortgagePlan, newLoan, owed, payment } from "../src/lib/mortgage.js";
import { forecast, holdings, paidIn, potValue, withdrawalFor } from "../src/lib/pension.js";
import { addMonths, canTakePension, incomeTax, monthsBetween, statePensionDate } from "../src/lib/uk.js";

const near = (a, b, by = 1) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);
const data = { accounts: [], entries: [], transactions: [], categories: [] };

test("income tax for 2026/27", () => {
  assert.equal(incomeTax(12570_00), 0);
  assert.equal(incomeTax(20000_00), 1486_00);
  assert.equal(incomeTax(50270_00), 7540_00);
  assert.equal(incomeTax(60000_00), 11432_00);
  // The Personal Allowance is gone by £125,140.
  assert.equal(incomeTax(125140_00), 42516_00);
  assert.equal(incomeTax(150000_00), 53703_00);
  // Scotland: 19% to £16,537, 20% to £29,526, 21% to £43,662, then 42%.
  near(incomeTax(29526_00, "scotland"), 753_73 + 2597_80);
  near(incomeTax(50000_00, "scotland"), 753_73 + 2597_80 + 2968_56 + 2661_96);
});

test("dates in months", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-03-10", -3), "2025-12-10");
  assert.equal(monthsBetween("2026-01-31", "2026-02-28"), 1);
  assert.equal(monthsBetween("2026-01-15", "2027-01-14"), 11);
  assert.equal(monthsBetween("2026-03-10", "2025-12-10"), -3);
});

test("State Pension age follows the law's tables", () => {
  assert.equal(statePensionDate("1960-04-05"), "2026-04-05");
  assert.equal(statePensionDate("1960-04-06"), "2026-05-06"); // 66 and 1 month
  assert.equal(statePensionDate("1961-03-05"), "2028-02-05"); // 66 and 11 months
  assert.equal(statePensionDate("1961-03-06"), "2028-03-06"); // 67
  assert.equal(statePensionDate("1977-04-05"), "2044-04-05");
  assert.equal(statePensionDate("1977-04-06"), "2044-05-06");
  assert.equal(statePensionDate("1977-10-06"), "2045-05-06");
  assert.equal(statePensionDate("1978-04-05"), "2046-03-06");
  assert.equal(statePensionDate("1978-04-06"), "2046-04-06"); // 68
});

test("pensions open at 55, or 57 from April 2028", () => {
  assert.ok(canTakePension("1972-01-01", "2027-06-01"));
  assert.ok(canTakePension("1973-01-01", "2028-04-05"));
  assert.ok(!canTakePension("1973-01-01", "2028-04-06"));
  assert.ok(canTakePension("1973-01-01", "2030-01-01"));
});

const pot = (more = {}) => ({
  name: "Work", provider: "", account_id: "", value: 0, paid_by: "amount", own: 0, employer: 0,
  funds: [{ name: "Fund", share: 10000, charge: 0, growth: 500, shares: 6000, bonds: 4000, property: 0, cash: 0 }], ...more,
});
const pension = (more = {}) => ({
  born: "1986-12-26", retire_age: 60, last_age: 90, salary: 40000_00, tax_region: "uk", state_weekly: 0, state_share: 10000, other_income: 0,
  other_from_age: 60, target_income: 0, lump_first: true, inflation: 0, pay_growth: 0, later_growth: 0, pots: [pot()], ...more,
});
const now = "2026-12-26";

test("a pot grows with compound interest and payments", () => {
  // £10,000 at 5% for 20 years; then £100 a month at 5% a year.
  near(forecast(data, pension({ pots: [pot({ value: 10000_00 })] }), now).mid.pot, 26532_98);
  const r = 1.05 ** (1 / 12);
  near(forecast(data, pension({ pots: [pot({ own: 80_00, employer: 20_00 })] }), now).mid.pot, (100_00 * (r ** 240 - 1)) / (r - 1));
  // Growth equal to inflation and charges leaves its value today unchanged.
  const flat = pension({ inflation: 500, pots: [pot({ value: 10000_00 })] });
  near(forecast(data, flat, now).mid.pot, 10000_00);
  assert.ok(forecast(data, flat, now).low.pot < 10000_00 && forecast(data, flat, now).high.pot > 10000_00);
});

test("contributions as a share of pay or of qualifying earnings", () => {
  near(paidIn(pot({ paid_by: "salary", own: 500, employer: 300 }), 36000_00).own, 150_00);
  near(paidIn(pot({ paid_by: "band", own: 500, employer: 300 }), 60000_00).employer, (44030_00 * 0.03) / 12);
  assert.equal(paidIn(pot({ paid_by: "band", own: 500, employer: 300 }), 5000_00).own, 0);
});

test("the income lasts exactly to the last age", () => {
  // £400,000 with no growth over 30 years: £100,000 tax-free, then £10,000 a year.
  const f = forecast(data, pension({ pots: [pot({ value: 400000_00, funds: [] })] }), now).mid;
  assert.equal(f.upfront, 100000_00);
  near(f.level, 10000_00, 100);
  assert.equal(f.runsOutAt, null);
  assert.ok(f.points.at(-1).age === 90 && f.points.at(-1).value < 10_00);
  // Asking for £12,000 instead empties £300,000 in 25 years.
  near(forecast(data, pension({ target_income: 12000_00, pots: [pot({ value: 400000_00, funds: [] })] }), now).mid.runsOutAt, 85, 0.2);
  // The tax-free cash is capped.
  assert.equal(forecast(data, pension({ pots: [pot({ value: 2000000_00, funds: [] })] }), now).mid.lump, 268275_00);
});

test("the pots fill the gap until the State Pension", () => {
  const p = pension({ state_weekly: 200_00, pots: [pot({ value: 400000_00, funds: [] })] });
  const f = forecast(data, p, now).mid;
  // £300,000 plus 22 years of £10,400 is £17,626.67 a year for 30 years, taxed.
  near(f.level, 17626_67 - incomeTax(17626_67), 100);
  near(withdrawalFor(f.level, 0, 0, "uk"), 17626_67, 100);
  assert.equal(withdrawalFor(5000_00, 10400_00, 0, "uk"), 0);
  // Counting half of it, or none.
  const counting = (state_share) => forecast(data, { ...p, state_share }, now).mid;
  assert.equal(counting(5000).phases.at(-1).state, 5200_00);
  assert.deepEqual(counting(0).phases.map((x) => x.state), [0]);
  near(counting(0).level, 10000_00, 100);
});

test("what the pots hold, and warnings", () => {
  const p = pension({ pots: [pot({ value: 1000_00, own: 6000_00 }), pot({ name: "Old", value: 1000_00, funds: [] })] });
  assert.deepEqual(holdings(data, p).parts.map((x) => [x.id, x.value]), [["shares", 600_00], ["bonds", 400_00], ["other", 1000_00]]);
  assert.deepEqual(forecast(data, p, now).warnings, ["allowance", "relief", "share:Old"]);
  assert.deepEqual(forecast(data, pension({ retire_age: 56 }), now).warnings, ["early"]);
  assert.equal(forecast(data, pension({ born: "" }), now), null);
  const linked = { ...data, accounts: [{ id: "a", opening_balance: 0 }], entries: [{ account_id: "a", date: "2026-01-01", value: 5000_00 }] };
  assert.equal(holdings(linked, pension({ pots: [pot({ account_id: "a", value: 1 })] })).total, 5000_00);
});

const loan = (more = {}) => ({
  name: "Home", lender: "", account_id: "", balance: 200000_00, balance_date: now, rate: 400, rate_until: "", later_rate: 0,
  end_date: "2051-12-26", kind: "repayment", interest_only: 0, payment: 0, overpay_monthly: 0, overpay_once: 0,
  overpay_once_on: "", overpay_allowance: 1000, early_charge: 0, property_value: 250000_00, ...more,
});

test("mortgage payments match published figures", () => {
  // orbitmoney.io, £200,000 over 25 years; moneysupermarket.com, £315,000 at 4.5%.
  for (const [rate, monthly] of [[350, 1001_25], [400, 1055_67], [500, 1169_18], [600, 1288_60]]) near(payment(200000_00, rate, 300), monthly);
  for (const [years, monthly] of [[20, 1992_85], [25, 1750_87], [35, 1490_76]]) near(payment(315000_00, 450, years * 12), monthly);
  const plan = mortgagePlan(data, loan(), now);
  near(plan.payment, 1055_67);
  near(plan.usual.interest, 116702_00, 100);
  assert.equal(plan.usual.months, 300);
  assert.equal(plan.usual.left, 0);
  assert.equal(plan.ltv, 0.8);
  assert.equal(payment(1200_00, 0, 12), 100_00);
});

test("overpaying matches the savings Lloyds publishes", () => {
  const saved = (more) => mortgagePlan(data, loan(more), now).saved;
  for (const [amount, months, interest] of [[50_00, 22, 9800_00], [100_00, 41, 18020_00], [200_00, 72, 31067_00]]) {
    assert.equal(saved({ overpay_monthly: amount }).months, months);
    near(saved({ overpay_monthly: amount }).interest, interest, 100);
  }
  for (const [amount, interest] of [[1000_00, 1706_00], [5000_00, 8308_00], [10000_00, 16080_00]]) near(saved({ overpay_once: amount }).interest, interest, 100);
});

test("rate changes, interest-only and early repayment charges", () => {
  const plan = mortgagePlan(data, loan({ rate_until: "2028-12-26", later_rate: 600 }), now);
  near(plan.later.payment, payment(plan.usual.rows[24].balance, 600, 276));
  assert.equal(plan.usual.left, 0);
  assert.deepEqual(laterPayments(loan({ later_rate: 100 }), plan).map((x) => x.rate), [0, 100, 200, 300]);

  const only = mortgagePlan(data, loan({ kind: "interest" }), now);
  near(only.payment, 666_67);
  assert.equal(only.usual.left, 200000_00);
  // Paying £10,000 off an interest-only loan lowers the interest.
  const less = mortgagePlan(data, loan({ kind: "interest", overpay_once: 10000_00 }), now);
  near(less.over.left, 190000_00);
  near(less.over.rows.at(-1).paid, 633_33);
  const part = mortgagePlan(data, loan({ kind: "part", interest_only: 50000_00 }), now);
  near(part.payment, payment(150000_00, 400, 300) + 166_67);
  near(part.usual.left, 50000_00);

  // 10% of £200,000 is free, and 3% is charged on the other £10,000.
  const fix = { rate_until: "2028-12-26", later_rate: 400, early_charge: 300, overpay_once: 30000_00 };
  near(mortgagePlan(data, loan(fix), now).saved.charge, 300_00);
  assert.equal(mortgagePlan(data, loan({ ...fix, overpay_once_on: "2029-02-01" }), now).saved.charge, 0);
});

test("the balance rolls forward from the date it was right", () => {
  const plan = mortgagePlan(data, loan({ balance_date: "2025-12-26", end_date: "2050-12-26" }), now);
  assert.equal(plan.started, 12);
  near(plan.balance, 195249_00, 3000);
  assert.ok(plan.balance < 200000_00);
  const linked = { ...data, entries: [{ account_id: "a", date: "2026-11-30", value: -150000_00 }] };
  assert.deepEqual(owed(linked, loan({ account_id: "a" })), { balance: 150000_00, date: "2026-11-30" });
  assert.equal(mortgagePlan(data, loan({ end_date: "2026-12-26" }), now), null);
  const years = byYear(mortgagePlan(data, loan(), now).usual.rows);
  assert.equal(years[0].year, "2027");
  assert.equal(years.at(-1).balance, 0);
  near(years.reduce((t, y) => t + y.repaid, 0), 200000_00);
});

test("other loans use the APR, as lenders' published examples do", () => {
  // Lloyds, £10,000 at 8.9% APR, by months; Nationwide, £10,000 at 6.2% APR.
  for (const [months, monthly] of [[12, 872_46], [24, 454_81], [36, 315_94], [48, 246_75], [60, 205_44]]) near(payment(10000_00, 890, months, true), monthly, 4);
  near(payment(10000_00, 620, 60, true), 193_47, 3);
  const car = (more = {}, apr = true) => ({ apr, details: loan({ balance: 10000_00, rate: 890, end_date: "2030-12-26", ...more }) });
  const plan = loanPlan(data, car(), now);
  near(plan.payment, 246_75, 4);
  near(plan.usual.interest, 1844_00, 200);
  assert.ok(loanPlan(data, car({}, false), now).payment > plan.payment);
  // Interest-free finance is just the balance divided up.
  near(loanPlan(data, car({ rate: 0 }), now).payment, 10000_00 / 48);
  assert.equal(loanPlan(data, car({ rate: 0 }), now).usual.interest, 0);
});

test("car finance with a balloon payment", () => {
  // Peugeot: £19,670 at 4.9% APR, 47 payments of £259.01, then £10,403. Spread
  // over 48 payments here, each is slightly less.
  const plan = loanPlan(data, { apr: true, details: loan({ balance: 19670_00, rate: 490, end_date: "2030-12-26", kind: "part", interest_only: 10403_00 }) }, now);
  near(plan.usual.left, 10403_00);
  assert.ok(plan.payment < 259_01 && plan.payment > 259_01 * 0.97, String(plan.payment));
});

test("overpaying a loan is free up to £8,000 a year", () => {
  const plan = (once) => loanPlan(data, { apr: true, details: loan({ balance: 20000_00, rate: 600, end_date: "2030-12-26", early_charge: 100, overpay_once: once }) }, now);
  assert.equal(plan(8000_00).saved.charge, 0);
  near(plan(10000_00).saved.charge, 20_00);
});

test("a new loan links to an account nothing else uses", () => {
  const accounts = ["a", "b", "c"].map((id) => ({ id, name: id, kind: "loan", currency: "GBP", archived: false }));
  const d = { ...data, accounts, mortgages: [loan({ account_id: "a" })], loans: [newLoan(now, "x", accounts[1])] };
  assert.deepEqual(freeLoanAccounts(d).map((a) => a.id), ["c"]);
  assert.equal(d.loans[0].details.name, "b");
});

test("a linked pot that has been emptied counts as nothing", () => {
  const pot = { account_id: "p", value: 50000_00 };
  const linked = (entries) => ({ ...data, accounts: [{ id: "p", opening_balance: 0 }], entries });
  assert.equal(potValue(linked([]), pot), 50000_00);
  assert.equal(potValue(linked([{ account_id: "p", date: "2026-12-01", value: 0 }]), pot), 0);
});
