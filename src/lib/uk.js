// UK pension and tax rules used by the calculators. The app works offline, so
// these are updated by hand. Last checked in December 2026 for 2026/27.
// Money is in pence.
export const TAX_YEAR = "2026/27";

/** gov.uk: full new State Pension from April 2026, with 35 qualifying years. */
export const FULL_STATE_PENSION = 24130;
export const ANNUAL_ALLOWANCE = 60000_00;
/** Income above which the annual allowance can be reduced. */
export const TAPER_FROM = 200000_00;
/** Most that can be taken tax-free across all pensions. */
export const LUMP_SUM_ALLOWANCE = 268275_00;
/** Automatic enrolment: contributions can be a share of pay between these. */
export const QUALIFYING_FROM = 6240_00;
export const QUALIFYING_TO = 50270_00;

const ALLOWANCE = 12570_00, ALLOWANCE_TAPER = 100000_00;
// [taxable income up to, rate], after the Personal Allowance.
const BANDS = {
  uk: [[37700_00, 0.2], [125140_00, 0.4], [Infinity, 0.45]],
  scotland: [[3967_00, 0.19], [16956_00, 0.2], [31092_00, 0.21], [62430_00, 0.42], [125140_00, 0.45], [Infinity, 0.48]],
};

/** Income Tax on a year's pension income. No National Insurance is due on it. */
export function incomeTax(income, region = "uk") {
  const allowance = Math.max(0, ALLOWANCE - Math.max(0, income - ALLOWANCE_TAPER) / 2);
  const taxable = Math.max(0, income - allowance);
  let tax = 0, from = 0;
  for (const [to, rate] of BANDS[region] ?? BANDS.uk) {
    if (taxable > from) tax += (Math.min(taxable, to) - from) * rate;
    from = to;
  }
  return tax;
}

const pad = (n) => String(n).padStart(2, "0");

/** A date some months later, kept inside shorter months. */
export function addMonths(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  const at = y * 12 + m - 1 + n;
  const yy = Math.floor(at / 12), mm = (((at % 12) + 12) % 12) + 1;
  const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  return `${yy}-${pad(mm)}-${pad(Math.min(d, last))}`;
}

/** Whole months from one date to another; negative if it is earlier. */
export function monthsBetween(a, b) {
  const [y1, m1, d1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number);
  const n = (y2 - y1) * 12 + m2 - m1;
  return addMonths(`${y1}-${pad(m1)}-${pad(d1)}`, n) > b ? n - 1 : n;
}

/** When someone reaches State Pension age under current law (Pensions Acts
 *  2007 and 2014): 66, then 67 and 68 phased in by date of birth. */
export function statePensionDate(born) {
  // How many bands that start on the 6th have passed since `from`.
  const band = (from) => monthsBetween(from, born);
  if (born < "1960-04-06") return addMonths(born, 66 * 12);
  if (born < "1961-03-06") return addMonths(born, 66 * 12 + band("1960-04-06") + 1);
  if (born < "1977-04-06") return addMonths(born, 67 * 12);
  if (born < "1978-04-06") return addMonths("2044-05-06", 2 * band("1977-04-06"));
  return addMonths(born, 68 * 12);
}

/** Whether pensions can normally be taken: from 55, or 57 from 6 April 2028. */
export function canTakePension(born, date) {
  const age = monthsBetween(born, date);
  return age >= 57 * 12 || (age >= 55 * 12 && date < "2028-04-06");
}
