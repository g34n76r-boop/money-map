mod commands;
mod model;
mod storage;

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use age::secrecy::SecretString;
use tauri::{Emitter, Manager};

use model::Vault;

/// An unlocked vault. Dropping it wipes the passphrase and the decrypted data.
pub struct Session {
    pub path: PathBuf,
    pub passphrase: SecretString,
    pub vault: Vault,
    /// Unsaved changes in memory.
    pub dirty: bool,
    /// Whether this session already copied the previous file to `.bak1`.
    /// Backups are rotated once per session so they hold earlier sessions,
    /// not the last few autosaves.
    pub rotated: bool,
    /// `saved_at` as it was in the file when it was unlocked.
    pub saved_at_on_unlock: u64,
}

pub struct AppState {
    pub session: Mutex<Option<Session>>,
    /// The vault file chosen in a dialog (or remembered from last time).
    /// The web UI never passes file paths to the backend.
    pub selected: Mutex<Option<PathBuf>>,
    pub last_activity: Mutex<Instant>,
    pub config_file: Option<PathBuf>,
}

impl AppState {
    pub fn touch(&self) {
        *self.last_activity.lock().unwrap() = Instant::now();
    }
}

pub fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Save the session if it has unsaved changes.
pub fn save_session(s: &mut Session) -> Result<u64, String> {
    let previous = s.vault.saved_at;
    s.vault.saved_at = now_secs();
    match storage::write_vault(&s.path, &s.vault, &s.passphrase, !s.rotated) {
        Ok(()) => {
            s.rotated = true;
            s.dirty = false;
            Ok(s.vault.saved_at)
        }
        Err(e) => {
            s.vault.saved_at = previous;
            Err(e.to_string())
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config_file = app
                .path()
                .app_config_dir()
                .ok()
                .map(|d| d.join("recent.json"));
            let remembered = config_file.as_deref().and_then(commands::read_recent);
            app.manage(AppState {
                session: Mutex::new(None),
                selected: Mutex::new(remembered),
                last_activity: Mutex::new(Instant::now()),
                config_file,
            });
            spawn_auto_lock(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let mut guard = state.session.lock().unwrap();
                if let Some(s) = guard.as_mut() {
                    if s.dirty {
                        if let Err(e) = save_session(s) {
                            // Keep the window open rather than lose changes.
                            api.prevent_close();
                            let _ = window.emit("save-failed", e);
                            return;
                        }
                    }
                }
                *guard = None;
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_status,
            commands::check_passphrase,
            commands::pick_existing_vault,
            commands::pick_new_vault,
            commands::create_vault,
            commands::unlock_vault,
            commands::lock_vault,
            commands::save_vault,
            commands::get_vault,
            commands::upsert_account,
            commands::delete_account,
            commands::reorder_accounts,
            commands::upsert_flow,
            commands::delete_flow,
            commands::upsert_schedule_item,
            commands::delete_schedule_item,
            commands::save_entries,
            commands::upsert_expense,
            commands::delete_expense,
            commands::save_category,
            commands::delete_category,
            commands::save_pension,
            commands::save_mortgages,
            commands::save_loans,
            commands::update_settings,
            commands::change_passphrase,
            commands::backup_vault,
            commands::heartbeat,
        ])
        .run(tauri::generate_context!())
        .expect("error while running money-map");
}

/// Locks the vault after the idle time set in its settings, saving first.
fn spawn_auto_lock(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(5));
        let state = app.state::<AppState>();
        let idle = state.last_activity.lock().unwrap().elapsed();
        let mut guard = state.session.lock().unwrap();
        let Some(s) = guard.as_mut() else { continue };
        let limit = Duration::from_secs(u64::from(s.vault.settings.auto_lock_minutes) * 60);
        if idle < limit {
            continue;
        }
        if s.dirty {
            if let Err(e) = save_session(s) {
                let _ = app.emit("save-failed", e);
                continue;
            }
        }
        *guard = None;
        let _ = app.emit("vault-locked", "idle");
    });
}
