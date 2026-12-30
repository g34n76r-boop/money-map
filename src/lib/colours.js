// Chart colours people can change by clicking the boxes in a chart's key. Each
// has an id and the colour in app.css it starts from. A chosen colour is set on
// the page as --c-<id>, and app.css uses that when it exists. It applies in
// both light and dark mode.
import { assetCategories, GROUPS } from "./finance.js";

/** Starting colours for spending categories, by slot. */
const SLOT_COLOURS = ["cash", "savings", "equities", "funds", "bonds", "metals", "crypto", "property"].map((g) => `--g-${g}`);

/** Starting colours of everything whose colour is set in app.css. */
export const BASES = {
  // Cashflow
  "flow-in": "--in", "flow-account": "--g-cash", "flow-untracked": "--g-other", "flow-out": "--out", "flow-rest": "--rest", "flow-short": "--neg",
  // Schedule
  "month-in": "--in", "month-out": "--out", "month-total": "--ink",
  // Spending each month
  "line-spent": "--g-cash", "line-target": "--woodland", "line-over": "--neg",
  // Pension forecast and allocation
  "pension-low": "--g-metals", "pension-mid": "--g-cash", "pension-high": "--g-savings",
  "hold-shares": "--g-equities", "hold-bonds": "--g-bonds", "hold-property": "--g-property", "hold-cash": "--g-cash", "hold-other": "--g-other",
  // Mortgage and loans
  "loan-now": "--g-cash", "loan-over": "--g-savings",
};

/** Starting colour of an investment category. Added ones take turns with three. */
export function assetBase(data, id) {
  if (GROUPS.some(([g]) => g === id)) return `--g-${id}`;
  const slot = assetCategories(data).find((c) => c.id === id)?.slot ?? 0;
  return `--g-own-${(slot % 3) + 1}`;
}

/** Starting colour of a row of spendingByCategory(). */
export const pieBase = (row) => SLOT_COLOURS[row.slot] ?? "--g-other";

/** The colour to draw something in: the chosen one, or the one it starts from. */
export const colourOf = (id, base = BASES[id]) => `var(--c-${id}, var(${base}))`;

/** The fill for an investment category. */
export const assetColour = (data, id) => colourOf(`own-${id}`, assetBase(data, id));

/** The fill for a row of spendingByCategory(). */
export const pieColour = (row) => colourOf(`pie-${row.id}`, pieBase(row));

/** The settings list with one colour changed. */
export const withColour = (list, key, colour) => [...list.filter((c) => c.key !== key), { key, colour }];

/** The settings list with these colours put back to how they started. */
export const withoutColours = (list, keys) => list.filter((c) => !keys.includes(c.key));

/** A typed colour code as "#rrggbb", or null if it isn't one. */
export function parseHex(text) {
  const m = /^#?([0-9a-f]{6})$/i.exec(text.trim());
  return m && `#${m[1].toLowerCase()}`;
}

/** "#rrggbb" as [hue 0-359, strength 0-100, brightness 0-100]. */
export function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60) % 360, Math.round(max ? (d / max) * 100 : 0), Math.round(max * 100)];
}

export function hsvToHex(h, s, v) {
  const part = (n) => {
    const k = (n + h / 60) % 6;
    const c = (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${part(5)}${part(3)}${part(1)}`;
}
