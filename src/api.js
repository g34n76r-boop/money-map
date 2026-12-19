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
  get: () => invoke("get_vault"),
  upsertAccount: (account) => invoke("upsert_account", { account }),
  deleteAccount: (id) => invoke("delete_account", { id }),
  upsertCategory: (category) => invoke("upsert_category", { category }),
  deleteCategory: (id) => invoke("delete_category", { id }),
  upsertTransaction: (transaction) => invoke("upsert_transaction", { transaction }),
  deleteTransaction: (id) => invoke("delete_transaction", { id }),
  updateSettings: (settings) => invoke("update_settings", { settings }),
  changePassphrase: (current, next, confirm) =>
    invoke("change_passphrase", { current, new: next, confirm }),
  backup: () => invoke("backup_vault"),
  heartbeat: () => invoke("heartbeat"),
  onLocked: (fn) => listen("vault-locked", fn),
  onSaveFailed: (fn) => listen("save-failed", (e) => fn(e.payload)),
};

export function money(cents, currency = "USD") {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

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
