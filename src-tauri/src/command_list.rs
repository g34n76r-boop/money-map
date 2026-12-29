// The commands the web UI can call. build.rs reads this to make a permission
// for each, and lib.rs to register them. capabilities/default.json then grants
// them by name, and a test checks that it matches.
macro_rules! with_commands {
    ($then:ident) => {
        $then![
            app_status,
            check_passphrase,
            pick_existing_vault,
            pick_new_vault,
            create_vault,
            unlock_vault,
            lock_vault,
            save_vault,
            upsert_account,
            delete_account,
            reorder_accounts,
            upsert_flow,
            delete_flow,
            save_cashflow_chart,
            upsert_schedule_item,
            delete_schedule_item,
            save_entries,
            upsert_expense,
            delete_expense,
            save_category,
            delete_category,
            save_pension,
            save_mortgages,
            save_loans,
            update_settings,
            change_passphrase,
            backup_vault,
            heartbeat,
        ]
    };
}
