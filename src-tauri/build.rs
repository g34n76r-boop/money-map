// Declaring the app's commands here makes Tauri generate one permission per
// command. Nothing is callable from the web UI unless capabilities/default.json
// grants it.
const COMMANDS: &[&str] = &[
    "app_status",
    "check_passphrase",
    "pick_existing_vault",
    "pick_new_vault",
    "create_vault",
    "unlock_vault",
    "lock_vault",
    "save_vault",
    "get_vault",
    "upsert_account",
    "delete_account",
    "reorder_accounts",
    "upsert_flow",
    "delete_flow",
    "upsert_schedule_item",
    "delete_schedule_item",
    "save_entries",
    "upsert_expense",
    "delete_expense",
    "save_category",
    "delete_category",
    "save_pension",
    "save_mortgages",
    "save_loans",
    "update_settings",
    "change_passphrase",
    "backup_vault",
    "heartbeat",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
