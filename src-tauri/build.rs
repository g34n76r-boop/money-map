// Declaring the app's commands here makes Tauri generate one permission per
// command. Nothing is callable from the web UI unless capabilities/default.json
// grants it.
include!("src/command_list.rs");

macro_rules! names {
    ($($name:ident,)*) => { &[$(stringify!($name)),*] };
}
const COMMANDS: &[&str] = with_commands!(names);

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
