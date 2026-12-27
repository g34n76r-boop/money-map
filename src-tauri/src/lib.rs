mod commands;
mod model;
mod storage;

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};

use age::secrecy::SecretString;
use tauri::{Emitter, Manager};

use model::Vault;
use uuid::Uuid;

/// An unlocked vault. Dropping it wipes the passphrase and the decrypted data.
pub struct Session {
    pub path: PathBuf,
    pub passphrase: SecretString,
    pub vault: Vault,
    /// Told apart from later sessions, in case a save outlasts this one.
    pub id: Uuid,
    /// Goes up with every change.
    pub revision: u64,
    /// The revision that is in the file.
    pub saved_revision: u64,
    /// Whether this session already copied the previous file to `.bak1`.
    /// Backups are rotated once per session so they hold earlier sessions,
    /// not the last few autosaves.
    pub rotated: bool,
    /// `saved_at` as it was in the file when it was unlocked.
    pub saved_at_on_unlock: u64,
    /// Held to keep other copies of the app out of this file.
    pub mark: Option<storage::OpenMark>,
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
        if let Err(e) = s.save() {
            let _ = self.app.emit("save-failed", e);
            return;
        }
        *guard = None;
        let _ = self.app.emit("vault-locked", "idle");
    }

    /// Save any changes and lock, or say why that failed and stay unlocked.
    pub fn save_and_lock(&self) -> Result<(), String> {
        let mut guard = self.session.lock().unwrap();
        if let Some(s) = guard.as_mut() {
            s.save()?;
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

/// Everything a save needs, copied so that the slow part runs without holding
/// up other commands.
pub struct Snapshot {
    session: Uuid,
    revision: u64,
    vault: Vault,
    passphrase: SecretString,
}

impl Snapshot {
    pub fn seal(&self) -> Result<Vec<u8>, String> {
        storage::seal(&self.vault, &self.passphrase).map_err(|e| e.to_string())
    }
}

impl Session {
    /// Whether there are changes that aren't in the file.
    pub fn dirty(&self) -> bool {
        self.revision != self.saved_revision
    }

    pub fn snapshot(&self) -> Snapshot {
        let mut vault = self.vault.clone();
        vault.saved_at = now_secs();
        Snapshot {
            session: self.id,
            revision: self.revision,
            vault,
            passphrase: self.passphrase.clone(),
        }
    }

    /// Put a sealed snapshot in the file, unless this session has already saved
    /// something as new, or it belongs to an earlier session.
    pub fn write(&mut self, snapshot: &Snapshot, cipher: &[u8]) -> Result<(), String> {
        if snapshot.session != self.id || snapshot.revision <= self.saved_revision {
            return Ok(());
        }
        storage::write_file(&self.path, cipher, !self.rotated).map_err(|e| e.to_string())?;
        self.rotated = true;
        self.saved_revision = snapshot.revision;
        self.vault.saved_at = snapshot.vault.saved_at;
        Ok(())
    }

    /// Save any changes now, holding on to the session throughout.
    pub fn save(&mut self) -> Result<(), String> {
        if !self.dirty() {
            return Ok(());
        }
        let snapshot = self.snapshot();
        self.write(&snapshot, &snapshot.seal()?)
    }
}

include!("command_list.rs");
macro_rules! handler {
    ($($name:ident,)*) => { tauri::generate_handler![$(commands::$name),*] };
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
        .invoke_handler(with_commands!(handler));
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

    fn session(path: PathBuf) -> Session {
        Session {
            path,
            passphrase: SecretString::from("a long test passphrase".to_string()),
            vault: Vault::new(1),
            id: Uuid::new_v4(),
            revision: 1,
            saved_revision: 0,
            rotated: false,
            saved_at_on_unlock: 0,
            mark: None,
        }
    }

    #[test]
    fn a_slow_save_never_replaces_a_newer_one() {
        let dir = tempfile::tempdir().unwrap();
        let mut s = session(dir.path().join("v.age"));
        let minutes = |s: &Session| {
            let v = storage::read_vault(&s.path, &s.passphrase).unwrap();
            v.settings.auto_lock_minutes
        };
        let slow = s.snapshot();
        let sealed = slow.seal().unwrap();
        // Changed while the first save was being encrypted: still to be saved.
        s.vault.settings.auto_lock_minutes = 9;
        s.revision += 1;
        s.write(&slow, &sealed).unwrap();
        assert!(s.dirty());
        assert_eq!(minutes(&s), 5);
        s.save().unwrap();
        assert!(!s.dirty());
        // The same slow save arriving last changes nothing.
        s.write(&slow, &sealed).unwrap();
        assert_eq!(minutes(&s), 9);
        // Nor does one from before the file was locked and opened again.
        let mut again = session(s.path.clone());
        again.saved_revision = 0;
        again.write(&slow, &sealed).unwrap();
        assert_eq!(minutes(&s), 9);
    }

    #[test]
    fn every_command_is_granted_and_nothing_else() {
        macro_rules! names {
            ($($name:ident,)*) => { vec![$(stringify!($name)),*] };
        }
        let commands: Vec<&str> = with_commands!(names);
        let file: serde_json::Value =
            serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
        let granted: Vec<&str> = file["permissions"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|p| p.as_str())
            .filter(|p| !p.starts_with("core:"))
            .collect();
        let wanted: Vec<String> = commands
            .iter()
            .map(|c| format!("allow-{}", c.replace('_', "-")))
            .collect();
        assert_eq!(granted, wanted);
    }
}
