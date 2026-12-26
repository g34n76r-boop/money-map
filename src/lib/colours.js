// Chart colours people can change. Each has a key, a name and the colour in
// app.css it starts from. A chosen colour is set on the page as --c-<key>, and
// app.css uses that when it exists. It applies in both light and dark mode.
import { GROUPS, SLOTS } from "./finance.js";

/** Starting colours for spending categories, by slot. */
export const SLOT_COLOURS = ["cash", "savings", "equities", "funds", "bonds", "metals", "crypto", "property"].map((g) => `--g-${g}`);

const CHARTS = [
  ["What you own", GROUPS.map(([g, name]) => [`own-${g}`, name, `--g-${g}`])],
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
];

/** Every colour on offer, by chart: [{ chart, items: [{ key, name, base }] }]. */
export function chartColours(data) {
  const item = ([key, name, base]) => ({ key, name, base });
  const list = CHARTS.map(([chart, items]) => ({ chart, items: items.map(item) }));
  const treats = data.categories.filter((c) => c.kind === "treat");
  const pie = treats.map((c, i) => item([`pie-${c.id}`, c.name, SLOT_COLOURS[i % SLOTS]]));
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
