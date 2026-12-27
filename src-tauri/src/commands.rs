//! The only functions the web UI can call. Each is listed in build.rs and
//! granted in capabilities/default.json. They all run off the main thread.

use std::fs::File;
use std::path::{Path, PathBuf};

use age::secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use tauri::State;
use tauri_plugin_dialog::DialogExt;
use zeroize::Zeroizing;

use crate::model::{
    self, Account, Entry, Expense, Flow, Loan, Mortgage, Pension, ScheduleItem, Settings, Vault,
};
use crate::{now_secs, save_session, storage, AppState, Session};

type Res<T> = Result<T, String>;

const MIN_PASSPHRASE_CHARS: usize = 12;

#[derive(Serialize)]
pub struct Status {
    unlocked: bool,
    /// The vault file that Unlock will open, if one is chosen.
    selected_path: Option<String>,
    selected_name: Option<String>,
}

#[derive(Serialize)]
pub struct VaultView<'a> {
    path: String,
    file_name: String,
    data: &'a Vault,
    dirty: bool,
    /// When the file was last saved before this unlock (unix seconds).
    saved_at_on_unlock: u64,
}

fn view(s: &Session) -> VaultView<'_> {
    VaultView {
        path: s.path.display().to_string(),
        file_name: file_name(&s.path),
        data: &s.vault,
        dirty: s.dirty,
        saved_at_on_unlock: s.saved_at_on_unlock,
    }
}

fn file_name(p: &Path) -> String {
    p.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Run `f` on the unlocked session, or fail if the vault is locked.
fn with_session<T>(state: &AppState, f: impl FnOnce(&mut Session) -> Res<T>) -> Res<T> {
    state.active();
    let mut guard = state.session.lock().unwrap();
    let s = guard.as_mut().ok_or("The vault is locked")?;
    f(s)
}

/// Apply a change to the vault and return the new view as JSON.
fn mutate(state: &AppState, f: impl FnOnce(&mut Vault) -> Res<()>) -> Res<serde_json::Value> {
    with_session(state, |s| {
        f(&mut s.vault)?;
        s.dirty = true;
        serde_json::to_value(view(s)).map_err(|e| e.to_string())
    })
}

fn secret(p: String) -> SecretString {
    // SecretString wipes its copy on drop; the incoming String is moved in.
    SecretString::from(p)
}

// ---- recent file -------------------------------------------------------

#[derive(Serialize, Deserialize)]
struct Recent {
    last_vault: PathBuf,
}

/// Only the location of the last vault is remembered, never its contents.
pub fn read_recent(config: &Path) -> Option<PathBuf> {
    let text = std::fs::read_to_string(config).ok()?;
    let r: Recent = serde_json::from_str(&text).ok()?;
    r.last_vault.exists().then_some(r.last_vault)
}

fn write_recent(state: &AppState, path: &Path) {
    if let Some(cfg) = &state.config_file {
        if let Some(dir) = cfg.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string(&Recent {
            last_vault: path.to_path_buf(),
        }) {
            let _ = std::fs::write(cfg, text);
        }
    }
}

/// Keeps other copies of the app out of the file while it is open here.
fn mark_open(state: &AppState, path: &Path) -> Res<Option<File>> {
    let Some(dir) = state.config_file.as_deref().and_then(Path::parent) else {
        return Ok(None);
    };
    storage::mark_open(&dir.join("open"), path).map_err(|e| e.to_string())
}

// ---- commands ------------------------------------------------------------

#[tauri::command(async)]
pub fn app_status(state: State<'_, AppState>) -> Status {
    let mut selected = state.selected.lock().unwrap();
    // Backing out of Getting Started leaves a file that was never created:
    // go back to the last real one.
    if !selected.as_ref().is_some_and(|p| p.exists()) {
        *selected = state.config_file.as_deref().and_then(read_recent);
    }
    Status {
        unlocked: state.session.lock().unwrap().is_some(),
        selected_path: selected.as_ref().map(|p| p.display().to_string()),
        selected_name: selected.as_deref().map(file_name),
    }
}

#[derive(Serialize)]
pub struct Strength {
    /// 0 (very weak) to 4 (very strong).
    score: u8,
    acceptable: bool,
    warning: Option<String>,
    suggestions: Vec<String>,
}

fn strength(p: &str) -> Strength {
    let e = zxcvbn::zxcvbn(p, &[]);
    let score = u8::from(e.score());
    let long_enough = p.chars().count() >= MIN_PASSPHRASE_CHARS;
    let mut suggestions: Vec<String> = e
        .feedback()
        .map(|f| f.suggestions().iter().map(|s| s.to_string()).collect())
        .unwrap_or_default();
    if !long_enough {
        suggestions.insert(
            0,
            format!("Use at least {MIN_PASSPHRASE_CHARS} characters."),
        );
    }
    Strength {
        score,
        acceptable: score >= 3 && long_enough,
        warning: e
            .feedback()
            .and_then(|f| f.warning())
            .map(|w| w.to_string()),
        suggestions,
    }
}

#[tauri::command(async)]
pub fn check_passphrase(passphrase: String) -> Strength {
    let p = Zeroizing::new(passphrase);
    strength(&p)
}

#[tauri::command(async)]
pub fn pick_existing_vault(app: tauri::AppHandle, state: State<'_, AppState>) -> Option<String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Open a money map file")
        .add_filter("money map file", &["age", "bak1", "bak2", "bak3"])
        .blocking_pick_file()?
        .into_path()
        .ok()?;
    let shown = picked.display().to_string();
    *state.selected.lock().unwrap() = Some(picked);
    Some(shown)
}

#[tauri::command(async)]
pub fn pick_new_vault(app: tauri::AppHandle, state: State<'_, AppState>) -> Res<Option<String>> {
    let Some(fp) = app
        .dialog()
        .file()
        .set_title("Create a new vault")
        .set_file_name("money-map.age")
        .add_filter("money map file", &["age"])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = with_extension(fp.into_path().map_err(|e| e.to_string())?);
    if path.exists() {
        return Err(
            "A file with that name already exists. Open it instead, or pick a new name.".into(),
        );
    }
    let shown = path.display().to_string();
    *state.selected.lock().unwrap() = Some(path);
    Ok(Some(shown))
}

fn with_extension(mut path: PathBuf) -> PathBuf {
    if path.extension().is_none() {
        path.set_extension("age");
    }
    path
}

#[tauri::command(async)]
pub fn create_vault(
    state: State<'_, AppState>,
    passphrase: String,
    confirm: String,
) -> Res<serde_json::Value> {
    let confirm = Zeroizing::new(confirm);
    let pass = secret(passphrase);
    if pass.expose_secret() != confirm.as_str() {
        return Err("The two passphrases don't match".into());
    }
    if !strength(pass.expose_secret()).acceptable {
        return Err("Choose a stronger passphrase".into());
    }
    if state.session.lock().unwrap().is_some() {
        return Err("A vault is already unlocked. Lock it first.".into());
    }
    let path = state
        .selected
        .lock()
        .unwrap()
        .clone()
        .ok_or("Choose where to save the vault")?;
    if path.exists() {
        return Err("That file already exists".into());
    }
    let mark = mark_open(&state, &path)?;
    let mut s = Session {
        path: path.clone(),
        passphrase: pass,
        vault: Vault::new(now_secs()),
        dirty: true,
        rotated: true,
        saved_at_on_unlock: 0,
        mark,
    };
    save_session(&mut s)?;
    write_recent(&state, &path);
    state.touch();
    let mut guard = state.session.lock().unwrap();
    let out = serde_json::to_value(view(&s)).map_err(|e| e.to_string());
    *guard = Some(s);
    out
}

/// Unlock the chosen file. A backup is never worked in itself: the user picks
/// where to keep the restored copy, and that becomes the open file.
#[tauri::command(async)]
pub fn unlock_vault(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    passphrase: String,
) -> Res<serde_json::Value> {
    let pass = secret(passphrase);
    if state.session.lock().unwrap().is_some() {
        return Err("A vault is already unlocked. Lock it first.".into());
    }
    let path = state
        .selected
        .lock()
        .unwrap()
        .clone()
        .ok_or("Choose a vault file first")?;
    let mark = mark_open(&state, &path)?;
    let vault = storage::read_vault(&path, &pass).map_err(|e| e.to_string())?;
    let restoring = vault.backup || storage::named_as_backup(&path);
    let mut s = Session {
        path: path.clone(),
        passphrase: pass,
        saved_at_on_unlock: vault.saved_at,
        vault,
        dirty: false,
        rotated: false,
        mark,
    };
    if restoring {
        let dest = pick_restored(&app, &path)?;
        s.mark = mark_open(&state, &dest)?;
        s.vault.backup = false;
        s.path = dest;
        save_session(&mut s)?;
        *state.selected.lock().unwrap() = Some(s.path.clone());
    }
    write_recent(&state, &s.path);
    state.touch();
    let out = serde_json::to_value(view(&s)).map_err(|e| e.to_string());
    *state.session.lock().unwrap() = Some(s);
    out
}

fn pick_restored(app: &tauri::AppHandle, backup: &Path) -> Res<PathBuf> {
    let picked = app
        .dialog()
        .file()
        .set_title("Choose where to keep the restored file")
        .set_file_name("money-map-restored.age")
        .add_filter("money map file", &["age"])
        .blocking_save_file()
        .ok_or("Nothing was restored. Choose where to keep the restored file, so that the backup stays as it is.")?;
    let dest = with_extension(picked.into_path().map_err(|e| e.to_string())?);
    if storage::same_file(backup, &dest) || storage::named_as_backup(&dest) {
        return Err(
            "Choose a name that isn't a backup's, so that the backup stays as it is.".into(),
        );
    }
    Ok(dest)
}

#[tauri::command(async)]
pub fn lock_vault(state: State<'_, AppState>) -> Res<()> {
    state.save_and_lock()
}

#[tauri::command(async)]
pub fn save_vault(state: State<'_, AppState>) -> Res<u64> {
    with_session(&state, |s| {
        if s.dirty {
            save_session(s)
        } else {
            Ok(s.vault.saved_at)
        }
    })
}

#[tauri::command(async)]
pub fn get_vault(state: State<'_, AppState>) -> Res<serde_json::Value> {
    with_session(&state, |s| {
        serde_json::to_value(view(s)).map_err(|e| e.to_string())
    })
}

#[derive(Deserialize)]
pub struct AccountInput {
    #[serde(default)]
    id: String,
    name: String,
    kind: String,
    archived: bool,
    tracked: bool,
    track_returns: bool,
    main: bool,
    /// Used only for a new account.
    added_on: String,
    #[serde(default)]
    category_id: String,
}

#[tauri::command(async)]
pub fn upsert_account(state: State<'_, AppState>, account: AccountInput) -> Res<serde_json::Value> {
    mutate(&state, |v| {
        v.upsert_account(Account {
            id: account.id,
            name: account.name,
            kind: account.kind,
            currency: String::new(),
            opening_balance: 0,
            archived: account.archived,
            tracked: account.tracked,
            track_returns: account.track_returns,
            main: account.main,
            added_on: account.added_on,
            category_id: account.category_id,
        })
    })
}

#[tauri::command(async)]
pub fn delete_account(state: State<'_, AppState>, id: String) -> Res<serde_json::Value> {
    mutate(&state, |v| v.delete_account(&id))
}

#[tauri::command(async)]
pub fn reorder_accounts(state: State<'_, AppState>, ids: Vec<String>) -> Res<serde_json::Value> {
    mutate(&state, |v| v.reorder_accounts(&ids))
}

#[derive(Deserialize)]
pub struct FlowInput {
    #[serde(default)]
    id: String,
    kind: String,
    account_id: String,
    to_account_id: Option<String>,
    /// Income source or spending heading.
    #[serde(default)]
    name: String,
    amount: String,
}

#[tauri::command(async)]
pub fn upsert_flow(state: State<'_, AppState>, flow: FlowInput) -> Res<serde_json::Value> {
    let amount = model::parse_amount(&flow.amount)?;
    mutate(&state, |v| {
        v.upsert_flow(
            Flow {
                id: flow.id,
                kind: flow.kind,
                account_id: flow.account_id,
                category_id: None,
                to_account_id: flow.to_account_id,
                amount,
            },
            &flow.name,
        )
    })
}

#[tauri::command(async)]
pub fn delete_flow(state: State<'_, AppState>, id: String) -> Res<serde_json::Value> {
    mutate(&state, |v| {
        v.delete_flow(&id);
        Ok(())
    })
}

#[derive(Deserialize)]
pub struct ScheduleInput {
    #[serde(default)]
    id: String,
    account_id: String,
    name: String,
    /// Signed: negative leaves the account.
    amount: String,
    frequency: String,
    day: u32,
    month: u32,
    subscription: bool,
}

#[tauri::command(async)]
pub fn upsert_schedule_item(
    state: State<'_, AppState>,
    item: ScheduleInput,
) -> Res<serde_json::Value> {
    let amount = model::parse_amount(&item.amount)?;
    mutate(&state, |v| {
        v.upsert_schedule_item(ScheduleItem {
            id: item.id,
            account_id: item.account_id,
            name: item.name,
            amount,
            frequency: item.frequency,
            day: item.day,
            month: item.month,
            subscription: item.subscription,
        })
    })
}

#[tauri::command(async)]
pub fn delete_schedule_item(state: State<'_, AppState>, id: String) -> Res<serde_json::Value> {
    mutate(&state, |v| {
        v.delete_schedule_item(&id);
        Ok(())
    })
}

#[derive(Deserialize)]
pub struct EntryInput {
    #[serde(default)]
    id: String,
    account_id: String,
    date: String,
    value: String,
    paid_in: String,
    withdrawn: String,
    /// Given instead of `paid_in` when the user typed the total so far.
    invested_total: Option<String>,
}

#[tauri::command(async)]
pub fn save_entries(
    state: State<'_, AppState>,
    entries: Vec<EntryInput>,
    remove: Vec<String>,
) -> Res<serde_json::Value> {
    let list = entries
        .into_iter()
        .map(|e| {
            Ok(Entry {
                value: model::parse_amount(&e.value)?,
                paid_in: model::parse_amount(&e.paid_in)?,
                withdrawn: model::parse_amount(&e.withdrawn)?,
                invested_total: e
                    .invested_total
                    .as_deref()
                    .map(model::parse_amount)
                    .transpose()?,
                id: e.id,
                account_id: e.account_id,
                date: e.date,
            })
        })
        .collect::<Res<Vec<_>>>()?;
    mutate(&state, |v| v.save_entries(list, &remove))
}

#[derive(Deserialize)]
pub struct ExpenseInput {
    #[serde(default)]
    id: String,
    date: String,
    item: String,
    /// The category's name; a new one is created.
    category: String,
    amount: String,
}

#[tauri::command(async)]
pub fn upsert_expense(state: State<'_, AppState>, expense: ExpenseInput) -> Res<serde_json::Value> {
    let amount = model::parse_amount(&expense.amount)?;
    mutate(&state, |v| {
        v.upsert_expense(
            Expense {
                id: expense.id,
                date: expense.date,
                item: expense.item,
                category_id: String::new(),
                amount,
            },
            &expense.category,
        )
    })
}

#[tauri::command(async)]
pub fn delete_expense(state: State<'_, AppState>, id: String) -> Res<serde_json::Value> {
    mutate(&state, |v| {
        v.delete_expense(&id);
        Ok(())
    })
}

#[derive(Deserialize)]
pub struct CategoryInput {
    id: String,
    name: String,
    kind: String,
}

#[tauri::command(async)]
pub fn save_category(
    state: State<'_, AppState>,
    category: CategoryInput,
) -> Res<serde_json::Value> {
    mutate(&state, |v| {
        v.save_category(&category.id, &category.name, &category.kind)
    })
}

#[tauri::command(async)]
pub fn delete_category(
    state: State<'_, AppState>,
    id: String,
    move_to: String,
) -> Res<serde_json::Value> {
    mutate(&state, |v| v.delete_category(&id, &move_to))
}

#[tauri::command(async)]
pub fn save_pension(state: State<'_, AppState>, pension: Pension) -> Res<serde_json::Value> {
    mutate(&state, |v| v.save_pension(pension))
}

#[tauri::command(async)]
pub fn save_mortgages(
    state: State<'_, AppState>,
    mortgages: Vec<Mortgage>,
) -> Res<serde_json::Value> {
    mutate(&state, |v| v.save_mortgages(mortgages))
}

#[tauri::command(async)]
pub fn save_loans(state: State<'_, AppState>, loans: Vec<Loan>) -> Res<serde_json::Value> {
    mutate(&state, |v| v.save_loans(loans))
}

#[tauri::command(async)]
pub fn update_settings(state: State<'_, AppState>, settings: Settings) -> Res<serde_json::Value> {
    mutate(&state, |v| v.update_settings(settings))
}

#[tauri::command(async)]
pub fn change_passphrase(
    state: State<'_, AppState>,
    current: String,
    new: String,
    confirm: String,
) -> Res<()> {
    let current = Zeroizing::new(current);
    let confirm = Zeroizing::new(confirm);
    let new = secret(new);
    with_session(&state, |s| {
        if s.passphrase.expose_secret() != current.as_str() {
            return Err("The current passphrase is wrong".into());
        }
        if new.expose_secret() != confirm.as_str() {
            return Err("The two new passphrases don't match".into());
        }
        if !strength(new.expose_secret()).acceptable {
            return Err("Choose a stronger passphrase".into());
        }
        let old = std::mem::replace(&mut s.passphrase, new);
        if let Err(e) = save_session(s) {
            s.passphrase = old;
            return Err(e);
        }
        Ok(())
    })
}

/// Save an encrypted copy, with any pending changes, to a place the user picks.
/// It is encrypted before asking, in case the vault locks in the meantime.
#[tauri::command(async)]
pub fn backup_vault(app: tauri::AppHandle, state: State<'_, AppState>) -> Res<Option<String>> {
    let (src, cipher) = with_session(&state, |s| {
        let mut copy = s.vault.clone();
        copy.backup = true;
        copy.saved_at = now_secs();
        let cipher = storage::seal(&copy, &s.passphrase).map_err(|e| e.to_string())?;
        Ok((s.path.clone(), cipher))
    })?;
    let Some(fp) = app
        .dialog()
        .file()
        .set_title("Save an encrypted backup")
        .set_file_name(format!("{}{}.age", storage::BACKUP_PREFIX, ymd(now_secs())))
        .add_filter("money map file", &["age"])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let dest = fp.into_path().map_err(|e| e.to_string())?;
    if storage::same_file(&src, &dest) {
        return Err("Choose a different file for the backup".into());
    }
    storage::write_file(&dest, &cipher, false).map_err(|e| e.to_string())?;
    Ok(Some(dest.display().to_string()))
}

/// Called by the UI on user activity, to postpone auto-lock.
#[tauri::command(async)]
pub fn heartbeat(state: State<'_, AppState>) -> bool {
    state.active();
    state.session.lock().unwrap().is_some()
}

/// Unix seconds to a UTC YYYY-MM-DD string.
fn ymd(secs: u64) -> String {
    // Howard Hinnant's civil_from_days.
    let z = (secs / 86_400) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_from_unix() {
        assert_eq!(ymd(0), "1970-01-01");
        assert_eq!(ymd(1_709_164_800), "2024-02-29");
    }

    #[test]
    fn passphrase_policy() {
        assert!(!strength("password123").acceptable);
        assert!(!strength("Tr0ub4dor&3").acceptable); // too short
        assert!(strength("velvet otter juggles nine cold lanterns").acceptable);
    }
}
