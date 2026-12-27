# Security design

Money map protects your financial data **at rest**: if someone gets the vault
file, a backup, or your disk, they cannot read it without the passphrase.

## What is in place

**Encryption**
- One file in the [age](https://age-encryption.org/v1) format, passphrase
  recipient (scrypt, work factor 2^18, about a second per unlock or save).
  Encryption is ChaCha20-Poly1305, so any tampering is detected on unlock.
- Pure Rust (`age` crate). No OpenSSL, SQLCipher or other C crypto.
- Before every write, the new ciphertext is decrypted again in memory to make
  sure it opens with the passphrase.
- The "last saved" time shown on unlock lives inside the encrypted,
  authenticated data, so an older copy swapped in for the current one shows
  an older date.

**Plaintext never touches disk**
- Decrypted data and the passphrase exist only in memory. The vault structs
  and the passphrase are wiped (`zeroize`) when the vault locks or the app
  closes. The JSON buffer is sized up front so it is not reallocated, which
  would leave unwiped copies.
- Files are created readable only by you (mode 0600 on Linux/macOS).
- The only plaintext the app writes is the *location* of the last vault
  (`recent.json` in the app config folder), so it can offer it at start-up, and
  your choice of light or dark mode (in the web view's local storage).

**Small attack surface**
- The UI is local files only, with a strict Content Security Policy:
  `default-src 'none'; script-src 'self'; style-src 'self'; connect-src ipc:`,
  no inline scripts or styles, no remote content, no `eval`.
- The UI can call exactly the app's own commands (listed in `command_list.rs`,
  granted in `capabilities/default.json`) plus listening for the lock event.
  It has no file system, shell, HTTP or dialog permission. File dialogs are
  opened by the Rust side, and the UI never passes file paths to the backend.
- `withGlobalTauri` is off and the prototype is frozen (`freezePrototype`).
- Dependencies are few and pinned to exact versions (`Cargo.toml`,
  `package.json`, lock files).

**Session**
- Auto-lock after idle time (1 to 120 minutes, default 5), including time the
  computer spends asleep. Pending changes are
  saved first; if the save fails, the vault stays open and an error is shown.
- Closing the window or quitting saves pending changes first.
- A vault can be open in only one copy of the app on a computer. Empty lock
  files in the app config folder keep track of this.
- New passphrases must be at least 12 characters and score 3 of 4 or better
  on the zxcvbn strength estimate.

## Known limits

- Data shown in the window lives in the web view's memory, which the app can't
  wipe. Locking drops it, but the operating system may have swapped memory to
  disk. Use full-disk encryption.
- Malware running as your user while the vault is unlocked can read it. No
  desktop app can prevent that.
- Changing the passphrase does not re-encrypt older `.bak` files or backups
  you made earlier: they still open with the old passphrase.
- Two computers changing the same vault at once, such as in a shared folder, is
  not prevented.
- Forgetting the passphrase means the data is gone. A printable recovery key
  is planned.
