mod commands;
mod model;
mod storage;

use std::fs::File;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};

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
    /// Held to keep other copies of the app out of this file.
    pub mark: Option<File>,
}

/// When the user was last active.
#[derive(Clone, Copy)]
pub struct Activity {
    running: Instant,
    clock: SystemTime,
}

impl Activity {
    fn now() -> Self {
        Self {
            running: Instant::now(),
            clock: SystemTime::now(),
        }
    }

    /// The longer of two measures. `Instant` stops while a Mac or Linux
    /// computer is asleep, and the clock can be set back.
    fn idle(&self) -> Duration {
        self.running
            .elapsed()
            .max(self.clock.elapsed().unwrap_or_default())
    }
}

pub struct AppState {
    pub session: Mutex<Option<Session>>,
    /// The vault file chosen in a dialog (or remembered from last time).
    /// The web UI never passes file paths to the backend.
    pub selected: Mutex<Option<PathBuf>>,
    pub last_activity: Mutex<Activity>,
    pub config_file: Option<PathBuf>,
    pub app: tauri::AppHandle,
}

impl AppState {
    pub fn touch(&self) {
        *self.last_activity.lock().unwrap() = Activity::now();
    }

    /// The user did something. Locks first if they were away too long, because
    /// waking the computer can bring them back before the regular check runs.
    pub fn active(&self) {
        self.lock_if_idle();
        self.touch();
    }

    /// Lock the vault, saving first, after the idle time in its settings.
    fn lock_if_idle(&self) {
        let mut guard = self.session.lock().unwrap();
        let Some(s) = guard.as_mut() else { return };
        let limit = Duration::from_secs(u64::from(s.vault.settings.auto_lock_minutes) * 60);
        if self.last_activity.lock().unwrap().idle() < limit {
            return;
        }
        if s.dirty {
            if let Err(e) = save_session(s) {
                let _ = self.app.emit("save-failed", e);
                return;
            }
        }
        *guard = None;
        let _ = self.app.emit("vault-locked", "idle");
    }

    /// Save any changes and lock, or say why that failed and stay unlocked.
    pub fn save_and_lock(&self) -> Result<(), String> {
        let mut guard = self.session.lock().unwrap();
        if let Some(s) = guard.as_mut() {
            if s.dirty {
                save_session(s)?;
            }
        }
        *guard = None; // wipes passphrase and data
        Ok(())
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
    let builder = tauri::Builder::default()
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
                last_activity: Mutex::new(Activity::now()),
                config_file,
                app: app.handle().clone(),
            });
            spawn_auto_lock(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if let Err(e) = state.save_and_lock() {
                    // Keep the window open rather than lose changes.
                    api.prevent_close();
                    let _ = window.emit("save-failed", e);
                }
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
        ]);
    #[cfg(target_os = "macos")]
    let builder = builder.menu(mac_menu).on_menu_event(|app, event| {
        if event.id() == QUIT {
            // Closing the window saves, and keeps it open if that fails.
            match app.get_webview_window("main") {
                Some(w) => drop(w.close()),
                None => app.exit(0),
            }
        }
    });
    builder
        .build(tauri::generate_context!())
        .expect("error while running money-map")
        .run(|app, event| {
            // Quitting from the Mac Dock, logging out and shutting down end the
            // app without closing the window, so this is the last chance.
            if let tauri::RunEvent::Exit = event {
                let _ = app.state::<AppState>().save_and_lock();
            }
        });
}

#[cfg(target_os = "macos")]
const QUIT: &str = "quit-money-map";

/// The usual Mac menu, except that Quit goes through closing the window. The
/// standard item ends the app at once, without a chance to save.
#[cfg(target_os = "macos")]
fn mac_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem};
    let menu = Menu::default(app)?;
    if let Some(first) = menu.items()?.first().and_then(|i| i.as_submenu()) {
        let last = first.items()?.len().saturating_sub(1);
        first.remove_at(last)?;
        let quit = MenuItem::with_id(app, QUIT, "Quit money map", true, Some("Cmd+Q"))?;
        first.append(&quit)?;
    }
    Ok(menu)
}

/// Checks every few seconds whether it is time to lock.
fn spawn_auto_lock(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(5));
        app.state::<AppState>().lock_if_idle();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn time_asleep_counts_as_idle() {
        let hour = Duration::from_secs(3600);
        let mut a = Activity::now();
        assert!(a.idle() < hour);
        // Asleep: the clock moved on and the running time didn't.
        a.clock -= hour;
        assert!(a.idle() >= hour);
        // Clock set back: the running time still counts.
        a.clock += 2 * hour;
        assert!(a.idle() < hour);
    }
}
