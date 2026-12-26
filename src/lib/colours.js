// Chart colours people can change. Each has a key, a name and the colour in
// app.css it starts from. A chosen colour is set on the page as --c-<key>, and
// app.css uses that when it exists. It applies in both light and dark mode.
import { assetCategories, GROUPS, SLOTS } from "./finance.js";

/** Starting colours for spending categories, by slot. */
export const SLOT_COLOURS = ["cash", "savings", "equities", "funds", "bonds", "metals", "crypto", "property"].map((g) => `--g-${g}`);

const CHARTS = [
  ["Cashflow", [
    ["flow-in", "Money in", "--in"],
    ["flow-account", "Accounts", "--g-cash"],
    ["flow-untracked", "Untracked accounts", "--g-other"],
    ["flow-out", "Spending", "--out"],
  ]],
  ["Schedule", [
    ["month-in", "Arrives", "--in"],
    ["month-out", "Leaves", "--out"],
    ["month-total", "Running total", "--ink"],
  ]],
  ["Spending each month", [
    ["line-spent", "Spent in the month", "--g-cash"],
    ["line-target", "Target zone", "--woodland"],
    ["line-over", "Over target", "--neg"],
  ]],
  ["Pension forecast", [
    ["pension-low", "Lower growth", "--g-metals"],
    ["pension-mid", "Expected growth", "--g-cash"],
    ["pension-high", "Higher growth", "--g-savings"],
  ], "pension_tab"],
  ["Pension allocation", [
    ["hold-shares", "Shares", "--g-equities"],
    ["hold-bonds", "Bonds", "--g-bonds"],
    ["hold-property", "Property", "--g-property"],
    ["hold-cash", "Cash", "--g-cash"],
    ["hold-other", "Other or not given", "--g-other"],
  ], "pension_tab"],
  ["Mortgage and loans", [
    ["loan-now", "As it is now", "--g-cash"],
    ["loan-over", "With overpayments", "--g-savings"],
  ], "loans_tab"],
];

/** Starting colour of an investment category. Added ones take turns with three. */
export function assetBase(data, id) {
  if (GROUPS.some(([g]) => g === id)) return `--g-${id}`;
  const slot = assetCategories(data).find((c) => c.id === id)?.slot ?? 0;
  return `--g-own-${(slot % 3) + 1}`;
}

/** The fill for an investment category. */
export const assetColour = (data, id) => `var(--c-own-${id}, var(${assetBase(data, id)}))`;

/** Every colour on offer, by chart: [{ chart, items: [{ key, name, base }] }]. */
export function chartColours(data) {
  const item = ([key, name, base]) => ({ key, name, base });
  const own = assetCategories(data).map((c) => item([`own-${c.id}`, c.name, assetBase(data, c.id)]));
  const list = [{ chart: "What you own", items: own }, ...CHARTS.filter(([, , tab]) => !tab || data.settings[tab] || (tab === "loans_tab" && data.settings.mortgage_tab)).map(([chart, items]) => ({ chart, items: items.map(item) }))];
  const treats = data.categories.filter((c) => c.kind === "treat");
  const pie = treats.map((c, i) => item([`pie-${c.id}`, c.name, SLOT_COLOURS[(c.slot ?? i) % SLOTS]]));
  if (treats.length > SLOTS) pie.push(item(["pie-other", "Other", "--g-other"]));
  if (pie.length) list.push({ chart: "Spending by category", items: pie });
  return list;
}

/** The fill for a row of spendingByCategory(). */
export const pieColour = (row) => `var(--c-pie-${row.id}, var(${SLOT_COLOURS[row.slot] ?? "--g-other"}))`;

/** The settings list with one colour changed, or put back when it is null. */
export function withColour(list, key, colour) {
  const rest = list.filter((c) => c.key !== key);
  return colour ? [...rest, { key, colour }] : rest;
}
