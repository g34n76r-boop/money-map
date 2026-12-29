// Thin wrappers over the backend commands. The UI never touches files,
// paths or crypto itself.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const api = {
  status: () => invoke("app_status"),
  checkPassphrase: (passphrase) => invoke("check_passphrase", { passphrase }),
  pickExisting: () => invoke("pick_existing_vault"),
  pickNew: () => invoke("pick_new_vault"),
  create: (passphrase, confirm) => invoke("create_vault", { passphrase, confirm }),
  unlock: (passphrase) => invoke("unlock_vault", { passphrase }),
  lock: () => invoke("lock_vault"),
  save: () => invoke("save_vault"),
  upsertAccount: (account) => invoke("upsert_account", { account }),
  deleteAccount: (id) => invoke("delete_account", { id }),
  reorderAccounts: (ids) => invoke("reorder_accounts", { ids }),
  upsertFlow: (flow) => invoke("upsert_flow", { flow }),
  saveCashflowChart: (chart) => invoke("save_cashflow_chart", { chart }),
  deleteFlow: (id) => invoke("delete_flow", { id }),
  upsertScheduleItem: (item) => invoke("upsert_schedule_item", { item }),
  deleteScheduleItem: (id) => invoke("delete_schedule_item", { id }),
  saveEntries: (entries, remove = []) => invoke("save_entries", { entries, remove }),
  upsertExpense: (expense) => invoke("upsert_expense", { expense }),
  deleteExpense: (id) => invoke("delete_expense", { id }),
  saveCategory: (category) => invoke("save_category", { category }),
  deleteCategory: (id, moveTo) => invoke("delete_category", { id, moveTo }),
  savePension: (pension) => invoke("save_pension", { pension }),
  saveMortgages: (mortgages) => invoke("save_mortgages", { mortgages }),
  saveLoans: (loans) => invoke("save_loans", { loans }),
  updateSettings: (settings) => invoke("update_settings", { settings }),
  changePassphrase: (current, next, confirm) =>
    invoke("change_passphrase", { current, new: next, confirm }),
  backup: () => invoke("backup_vault"),
  heartbeat: () => invoke("heartbeat"),
  onLocked: (fn) => listen("vault-locked", fn),
  onSaveFailed: (fn) => listen("save-failed", (e) => fn(e.payload)),
};

/** Make a change and pass on the new view, or say why it was refused. Gives
 *  whether it worked. */
export async function attempt(work, onChange, onError) {
  try {
    onChange(await work());
    return true;
  } catch (e) {
    onError(errText(e));
    return false;
  }
}

export function money(cents, currency = "GBP") {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/** For chart axes: £1.2K rather than £1,200.00. */
export function moneyShort(cents, currency = "GBP") {
  const v = cents / 100;
  const digits = Math.abs(v) < 10000 ? { maximumFractionDigits: 0 } : { notation: "compact", maximumFractionDigits: 1 };
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, ...digits }).format(v);
  } catch {
    return String(Math.round(v));
  }
}

/** "1 Jan 2027" from "2027-01-01". */
export function niceDate(d) {
  return new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Class for a figure that is good when up and bad when down. */
export const tone = (v) => (v > 0 ? "pos" : v < 0 ? "neg" : "");

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Minor units to an editable string, e.g. -1234 -> "-12.34". */
export function centsToInput(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function when(secs) {
  if (!secs) return "never";
  return new Date(secs * 1000).toLocaleString();
}

export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function errText(e) {
  return typeof e === "string" ? e : e?.message ?? String(e);
}
