// The sums behind the Mortgage and Loans tabs. Mortgages
// charge a twelfth of the yearly rate each month, as the published UK
// calculators do. An APR counts interest on interest, so its monthly rate is a
// little lower. Percentages are in hundredths of a percent, money in pence.
import { entriesFor } from "./finance.js";
import { addMonths, monthsBetween } from "./uk.js";

/** Most that can be overpaid on a personal loan in a year before a lender may
 *  charge for it (moneysavingexpert.com, checked December 2026). */
export const LOAN_FREE_OVERPAYMENT = 8000_00;

const monthlyRate = (rate, apr) => (apr ? (1 + rate / 10000) ** (1 / 12) - 1 : rate / 120000);

/** Details for a new mortgage or loan, linked to an account if there is one. */
export const blankLoan = (now, name, account, years) => ({
  name: account?.name ?? name, lender: "", account_id: account?.id ?? "", balance: 0, balance_date: now, rate: 0, rate_until: "", later_rate: 0,
  end_date: addMonths(now, years * 12), kind: "repayment", interest_only: 0, payment: 0, overpay_monthly: 0, overpay_once: 0, overpay_once_on: "",
  overpay_allowance: 1000, early_charge: 0, property_value: 0,
});
export const newLoan = (now, name, account) => ({ apr: true, details: blankLoan(now, name, account, 5) });

/** A pounds-only account for a new loan: one not used by a calculator yet. */
export const freeLoanAccounts = (data) => {
  const used = [...data.mortgages, ...data.loans.map((l) => l.details)].map((m) => m.account_id);
  return data.accounts.filter((a) => !a.archived && a.kind === "loan" && a.currency === "GBP" && !used.includes(a.id));
};

/** Level monthly payment that clears `balance` over `months`. */
export function payment(balance, rate, months, apr = false) {
  if (months <= 0) return balance;
  const r = monthlyRate(rate, apr);
  return r ? (balance * r) / (1 - (1 + r) ** -months) : balance / months;
}

/** Amount owed and the date it was right: the account's latest entry, or the
 *  figures typed in. */
export function owed(data, m) {
  const e = m.account_id && entriesFor(data, m.account_id).at(-1);
  return e ? { balance: Math.max(0, -e.value), date: e.date } : { balance: m.balance, date: m.balance_date };
}

/** Month by month until the loan is paid off or the term ends. `split` is the
 *  interest-only part. In month n, `once(n)` is overpaid at the start and
 *  `extra(n)` with the payment, off the repayment part first. Payments stay
 *  those of the loan without overpayments, apart from interest on the
 *  interest-only part, so overpaying ends the loan sooner. */
function schedule({ balance, date, months, split, m, once, extra }) {
  const rows = [{ n: 0, date, balance, interest: 0, paid: 0, extra: 0 }];
  let repay = balance - split, only = split, plain = repay;
  let rate = null, pay = 0, charge = 0;
  let year = "", yearStart = 0, over = 0;
  for (let n = 1; n <= months && repay + only > 0.5; n++) {
    const from = addMonths(date, n - 1);
    const now = m.rate_until && from >= m.rate_until ? m.later_rate : m.rate;
    if (now !== rate) {
      // The lender works out a new payment when the rate changes.
      rate = now;
      pay = payment(plain, rate, months - n + 1, m.apr);
    }
    if (from.slice(0, 4) !== year) [year, yearStart, over] = [from.slice(0, 4), repay + only, 0];
    let more = 0;
    const overpay = (amount) => {
      const a = Math.min(repay + only, amount), offRepay = Math.min(repay, a);
      repay -= offRepay;
      only -= a - offRepay;
      more += a;
    };
    overpay(once(n));
    const r = monthlyRate(rate, m.apr), interest = (repay + only) * r;
    const usual = Math.min(pay, repay * (1 + r));
    const paid = usual + only * r;
    repay = repay * (1 + r) - usual;
    plain = plain * (1 + r) - pay;
    overpay(extra(n));
    if (more && (!m.rate_until || from < m.rate_until)) {
      const free = m.free ?? (yearStart * m.overpay_allowance) / 10000;
      charge += ((Math.max(0, over + more - free) - Math.max(0, over - free)) * m.early_charge) / 10000;
    }
    over += more;
    const left = repay + only;
    rows.push({ n, date: addMonths(date, n), balance: left < 0.5 ? 0 : left, interest, paid, extra: more, rate });
  }
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  return { rows, interest: sum("interest"), charge, months: rows.length - 1, left: rows.at(-1).balance };
}

/** The loan as it stands and with overpayments, or null if there is nothing
 *  left to work out. */
export function mortgagePlan(data, m, today) {
  const { balance, date } = owed(data, m);
  const months = date && m.end_date ? monthsBetween(date, m.end_date) : 0;
  if (balance <= 0 || months <= 0) return null;
  const split = m.kind === "interest" ? balance : m.kind === "part" ? Math.min(balance, m.interest_only) : 0;
  const base = { balance, date, months, split, m };
  const usual = schedule({ ...base, once: () => 0, extra: () => 0 });
  // Overpayments start now; the one-off is made in its month, or straight away.
  const started = Math.max(0, monthsBetween(date, today));
  const onceIn = m.overpay_once_on ? Math.max(started, monthsBetween(date, m.overpay_once_on)) : started;
  const overpays = m.overpay_monthly > 0 || m.overpay_once > 0;
  const over = overpays
    ? schedule({ ...base, once: (n) => (n === onceIn + 1 ? m.overpay_once : 0), extra: (n) => (n > started ? m.overpay_monthly : 0) })
    : null;
  const at = usual.rows[Math.min(started, usual.months)];
  const next = usual.rows[Math.min(started + 1, usual.months)];
  const later = m.rate_until ? usual.rows.find((r) => r.n > 0 && addMonths(date, r.n - 1) >= m.rate_until) : null;
  return {
    balance: at.balance, date, usual, over,
    started,
    payment: next.paid,
    rate: next.rate,
    // Only a change that is still to come.
    later: later && later.n > started + 1 ? { date: m.rate_until, payment: later.paid, balance: usual.rows[later.n - 1].balance, months: months - later.n + 1 } : null,
    interestLeft: usual.rows.slice(started + 1).reduce((t, r) => t + r.interest, 0),
    split,
    ltv: m.property_value ? at.balance / m.property_value : null,
    saved: over ? { interest: usual.interest - over.interest, months: usual.left > 0.5 && over.left > 0.5 ? 0 : usual.months - over.months, charge: over.charge } : null,
  };
}

/** The same for a loan that isn't a mortgage. */
export const loanPlan = (data, loan, today) =>
  mortgagePlan(data, { ...loan.details, rate_until: "", apr: loan.apr, free: LOAN_FREE_OVERPAYMENT }, today);

/** Payment after the current rate ends, at rates around the one expected. */
export function laterPayments(m, plan) {
  if (!plan.later) return [];
  const only = Math.min(plan.later.balance, plan.split);
  return [-200, -100, 0, 100, 200].map((d) => m.later_rate + d).filter((r) => r >= 0).map((rate) => ({
    rate, payment: payment(plan.later.balance - only, rate, plan.later.months) + (only * rate) / 120000,
  }));
}

/** One row a calendar year from the schedule, for the table and chart. */
export function byYear(rows) {
  const years = [];
  for (const r of rows.slice(1)) {
    const year = r.date.slice(0, 4);
    if (years.at(-1)?.year !== year) years.push({ year, interest: 0, repaid: 0, balance: 0 });
    const y = years.at(-1);
    y.interest += r.interest;
    y.repaid += r.paid + r.extra - r.interest;
    y.balance = r.balance;
  }
  return years;
}
