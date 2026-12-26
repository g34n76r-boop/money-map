//! Reading and writing the encrypted vault file.
//!
//! The file is a standard age file encrypted to a passphrase (scrypt), so it
//! can also be opened with the reference tool: `age -d money-map.age`.
//! The plaintext JSON only ever exists in memory, in buffers that are wiped
//! when dropped. Saves go to a temporary file next to the vault, are flushed
//! to disk and then renamed over the old file, so a crash mid-save never
//! leaves a half-written vault.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use age::secrecy::SecretString;
use zeroize::Zeroizing;

use crate::model::{Vault, FORMAT_VERSION};

/// How many earlier versions of the vault to keep beside it.
pub const KEEP_BACKUPS: usize = 3;

/// scrypt work factor (log2 N) for new encryptions. 2^18 takes roughly a
/// second on a laptop, which is what the age CLI aims for too.
#[cfg(not(test))]
const WORK_FACTOR: u8 = 18;
#[cfg(test)]
const WORK_FACTOR: u8 = 10;

#[derive(Debug)]
pub enum StorageError {
    WrongPassphrase,
    NotAVault,
    Io(std::io::Error),
    Other(String),
}

impl std::fmt::Display for StorageError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::WrongPassphrase => write!(f, "Wrong passphrase, or the file is damaged"),
            Self::NotAVault => write!(f, "This file is not a money-map vault"),
            Self::Io(e) => write!(f, "File error: {e}"),
            Self::Other(s) => write!(f, "{s}"),
        }
    }
}

impl From<std::io::Error> for StorageError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e)
    }
}

/// Encrypt the vault to an age file body.
pub fn encrypt(vault: &Vault, passphrase: &SecretString) -> Result<Vec<u8>, StorageError> {
    // Serialize into a buffer sized exactly up front so it never reallocates
    // (a reallocation would leave an unwiped copy of the plaintext behind).
    let size = json_len(vault)?;
    let mut plain = Zeroizing::new(Vec::with_capacity(size));
    serde_json::to_writer(&mut *plain, vault).map_err(|e| StorageError::Other(e.to_string()))?;

    let mut recipient = age::scrypt::Recipient::new(passphrase.clone());
    recipient.set_work_factor(WORK_FACTOR);
    age::encrypt(&recipient, &plain).map_err(|e| StorageError::Other(e.to_string()))
}

/// Decrypt an age file body into a vault.
pub fn decrypt(bytes: &[u8], passphrase: &SecretString) -> Result<Vault, StorageError> {
    if !bytes.starts_with(b"age-encryption.org/v1\n") {
        return Err(StorageError::NotAVault);
    }
    let mut identity = age::scrypt::Identity::new(passphrase.clone());
    // Accept files made with a higher work factor (e.g. by the age CLI on a
    // fast machine) but refuse absurd ones that would hang the app.
    identity.set_max_work_factor(22);
    let plain = Zeroizing::new(age::decrypt(&identity, bytes).map_err(|e| match e {
        age::DecryptError::DecryptionFailed | age::DecryptError::NoMatchingKeys => {
            StorageError::WrongPassphrase
        }
        other => StorageError::Other(format!("Could not decrypt: {other}")),
    })?);
    let mut vault: Vault = serde_json::from_slice(&plain).map_err(|_| StorageError::NotAVault)?;
    if vault.format_version > FORMAT_VERSION {
        return Err(StorageError::Other(
            "This vault was made by a newer version of money-map".into(),
        ));
    }
    vault.upgrade();
    Ok(vault)
}

pub fn read_vault(path: &Path, passphrase: &SecretString) -> Result<Vault, StorageError> {
    let bytes = fs::read(path)?;
    decrypt(&bytes, passphrase)
}

/// Encrypt and write the vault atomically. When `rotate` is true the
/// current file is first copied to `<name>.bak1` and older copies shift up.
pub fn write_vault(
    path: &Path,
    vault: &Vault,
    passphrase: &SecretString,
    rotate: bool,
) -> Result<(), StorageError> {
    let cipher = encrypt(vault, passphrase)?;
    // Check the bytes we are about to write really open with this passphrase.
    decrypt(&cipher, passphrase)?;

    if rotate && path.exists() {
        rotate_backups(path)?;
    }

    let tmp = temp_path(path);
    {
        let mut f = private_create(&tmp).or_else(|_| {
            // A stale temp file from a crash: replace it.
            let _ = fs::remove_file(&tmp);
            private_create(&tmp)
        })?;
        f.write_all(&cipher)?;
        f.sync_all()?;
    }
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(e.into());
    }
    sync_dir(path);
    Ok(())
}

/// Copy the encrypted vault file as it is on disk. The copy stays encrypted.
pub fn copy_vault(src: &Path, dest: &Path) -> Result<(), StorageError> {
    if same_file(src, dest) {
        return Err(StorageError::Other(
            "Choose a different file for the backup".into(),
        ));
    }
    let tmp = temp_path(dest);
    fs::copy(src, &tmp)?;
    // Windows needs write access to flush a file to disk.
    OpenOptions::new().write(true).open(&tmp)?.sync_all()?;
    fs::rename(&tmp, dest)?;
    sync_dir(dest);
    Ok(())
}

pub fn backup_path(path: &Path, n: usize) -> PathBuf {
    let mut s = path.as_os_str().to_owned();
    s.push(format!(".bak{n}"));
    PathBuf::from(s)
}

fn rotate_backups(path: &Path) -> Result<(), StorageError> {
    for n in (1..KEEP_BACKUPS).rev() {
        let from = backup_path(path, n);
        if from.exists() {
            fs::rename(&from, backup_path(path, n + 1))?;
        }
    }
    // Copy rather than rename so the vault file itself is never missing.
    let b1 = backup_path(path, 1);
    fs::copy(path, &b1)?;
    Ok(())
}

/// Create a new file readable only by the current user (on Unix; on Windows
/// files inherit the user-profile folder's permissions).
fn private_create(path: &Path) -> std::io::Result<File> {
    let mut o = OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.mode(0o600);
    }
    o.open(path)
}

fn temp_path(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    path.with_file_name(format!(".{name}.tmp"))
}

fn same_file(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => false,
    }
}

#[cfg(unix)]
fn sync_dir(path: &Path) {
    if let Some(dir) = path.parent() {
        if let Ok(d) = File::open(if dir.as_os_str().is_empty() {
            Path::new(".")
        } else {
            dir
        }) {
            let _ = d.sync_all();
        }
    }
}
#[cfg(not(unix))]
fn sync_dir(_path: &Path) {}

/// Byte length of the vault's JSON, measured without allocating it.
fn json_len(vault: &Vault) -> Result<usize, StorageError> {
    struct Counter(usize);
    impl Write for Counter {
        fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
            self.0 += b.len();
            Ok(b.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }
    let mut c = Counter(0);
    serde_json::to_writer(&mut c, vault).map_err(|e| StorageError::Other(e.to_string()))?;
    Ok(c.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Vault;

    fn pass(s: &str) -> SecretString {
        SecretString::from(s.to_string())
    }

    #[test]
    fn round_trip_and_wrong_passphrase() {
        let v = Vault::new(42);
        let c = encrypt(&v, &pass("correct horse battery staple")).unwrap();
        assert!(c.starts_with(b"age-encryption.org/v1\n"));
        assert!(!c.windows(6).any(|w| w == b"Salary"), "plaintext leaked");
        assert_eq!(
            decrypt(&c, &pass("correct horse battery staple")).unwrap(),
            v
        );
        assert!(matches!(
            decrypt(&c, &pass("nope")),
            Err(StorageError::WrongPassphrase)
        ));
        assert!(matches!(
            decrypt(b"{}", &pass("x")),
            Err(StorageError::NotAVault)
        ));
    }

    #[test]
    fn atomic_write_keeps_backups() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("v.age");
        let p = pass("a long test passphrase");
        let mut v = Vault::new(1);
        for i in 0..5u64 {
            v.saved_at = i;
            write_vault(&path, &v, &p, true).unwrap();
        }
        assert_eq!(read_vault(&path, &p).unwrap().saved_at, 4);
        assert_eq!(read_vault(&backup_path(&path, 1), &p).unwrap().saved_at, 3);
        assert_eq!(read_vault(&backup_path(&path, 3), &p).unwrap().saved_at, 1);
        assert!(!backup_path(&path, 4).exists());
        assert!(!temp_path(&path).exists());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }

        let copy = dir.path().join("copy.age");
        copy_vault(&path, &copy).unwrap();
        assert_eq!(read_vault(&copy, &p).unwrap().saved_at, 4);
        assert!(copy_vault(&path, &path).is_err());
    }

    /// The vault must open with the age reference CLI, so users are never
    /// locked into this app. Skipped when `age` is not installed.
    #[test]
    fn age_cli_can_decrypt() {
        let Ok(out) = std::process::Command::new("age").arg("--version").output() else {
            eprintln!("age CLI not installed; skipping");
            return;
        };
        assert!(out.status.success());
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("v.age");
        let v = Vault::new(7);
        write_vault(&path, &v, &pass("cli-test-passphrase"), false).unwrap();
        // The age CLI reads passphrases only from a terminal, so run it under
        // `script` to give it one.
        if std::process::Command::new("script")
            .arg("--version")
            .output()
            .is_err()
        {
            eprintln!("`script` not available; skipping");
            return;
        }
        let cmd = format!("age -d {}", path.display());
        let out = std::process::Command::new("sh")
            .arg("-c")
            .arg(format!(
                "(sleep 1; printf 'cli-test-passphrase\\n') | script -qec '{cmd}' /dev/null"
            ))
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(
            text.contains("\"format_version\":2"),
            "age CLI output: {text}"
        );
    }
}
