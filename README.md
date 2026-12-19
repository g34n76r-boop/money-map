# money-map

An offline personal finance tracker for Linux, Windows and macOS. Everything
you enter is kept in **one encrypted file** that you can back up, archive and
restore by copying it. Nothing is ever sent over the network.

![Transactions view](docs/transactions.png)

## What it does (prototype)

- Accounts (checking, savings, credit, cash, …) with opening balances and net worth per currency
- Transactions entered by hand, with payee, memo, category and in/out amount
- Categories (income and expense), monthly in/out/net summary and spending by category
- Filter by account and month, search payee and memo
- Auto-save a few seconds after each change, `Ctrl+S` to save now, `Ctrl+L` to lock
- Auto-lock after a configurable idle time (default 5 minutes)
- Encrypted backups to any location; the last three versions are also kept beside the file
- Change passphrase

No bank imports, by design.

## The vault file

- Format: a standard [age](https://age-encryption.org) file encrypted to your
  passphrase (scrypt). The plaintext inside is JSON.
- You are never locked in: `age -d money-map.age > money-map.json` decrypts it
  with the reference CLI (tested in `storage::tests::age_cli_can_decrypt`).
- On unlock the whole file is decrypted into memory. On save the whole vault
  is encrypted, written to a temporary file next to it, flushed to disk and
  renamed over the old one, so a crash never leaves a half-written vault.
- The first save of each session copies the previous file to `<name>.bak1`
  (older ones move to `.bak2` and `.bak3`).
- **Backup** = the Backup… button (or copy the file yourself).
  **Restore** = "Open a vault…" and choose the copy.

There is no way to recover the data without the passphrase. A printable
recovery key and an optional key file / YubiKey second factor are planned.

See [SECURITY.md](SECURITY.md) for the security design and its limits.

## Build and run

Requirements: Rust (stable), Node.js 20+, and the
[Tauri 2 system prerequisites](https://v2.tauri.app/start/prerequisites/)
for your OS (on Debian/Ubuntu: `libwebkit2gtk-4.1-dev build-essential libssl-dev librsvg2-dev`).

```sh
npm install
npm run tauri dev       # run in development
npm run tauri build     # make installers in src-tauri/target/release/bundle
```

Tests:

```sh
cd src-tauri && cargo test
```

## Layout

| Path | What it is |
| --- | --- |
| `src-tauri/src/model.rs` | The vault's data model and validation |
| `src-tauri/src/storage.rs` | age encryption, atomic save, backups |
| `src-tauri/src/commands.rs` | The only functions the UI can call |
| `src-tauri/src/lib.rs` | App setup, session state, auto-lock, save on close |
| `src-tauri/capabilities/default.json` | What the UI is allowed to do |
| `src/` | Svelte 5 UI |
