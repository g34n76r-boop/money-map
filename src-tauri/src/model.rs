//! The data kept inside the encrypted vault file.
//!
//! Money is stored as integer minor units (cents) so totals never drift the
//! way floating point does. Every struct wipes its contents from memory when
//! it is dropped.

use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop};

/// Version of the JSON layout inside the age file. Bump on breaking changes.
pub const FORMAT_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Vault {
    pub format_version: u32,
    /// Unix seconds when the vault was first created.
    pub created_at: u64,
    /// Unix seconds of the last successful save. Lives inside the encrypted,
    /// authenticated payload, so it can be shown on unlock to spot an old copy.
    pub saved_at: u64,
    pub settings: Settings,
    pub accounts: Vec<Account>,
    pub categories: Vec<Category>,
    pub transactions: Vec<Transaction>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Settings {
    /// Lock after this many minutes without activity. 1..=120.
    pub auto_lock_minutes: u32,
    /// ISO 4217 code used when a new account doesn't name one.
    pub default_currency: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            auto_lock_minutes: 5,
            default_currency: "USD".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Account {
    pub id: String,
    pub name: String,
    /// checking, savings, credit, cash, investment, loan or other.
    pub kind: String,
    pub currency: String,
    /// Balance before the first recorded transaction, in minor units.
    pub opening_balance: i64,
    pub archived: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Category {
    pub id: String,
    pub name: String,
    /// income or expense.
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Transaction {
    pub id: String,
    pub account_id: String,
    /// YYYY-MM-DD.
    pub date: String,
    pub payee: String,
    pub memo: String,
    /// Signed minor units: negative is money out, positive is money in.
    pub amount: i64,
    pub category_id: Option<String>,
}

pub const ACCOUNT_KINDS: &[&str] = &[
    "checking",
    "savings",
    "credit",
    "cash",
    "investment",
    "loan",
    "other",
];
pub const CATEGORY_KINDS: &[&str] = &["income", "expense"];

impl Vault {
    pub fn new(now: u64) -> Self {
        let cat = |name: &str, kind: &str| Category {
            id: new_id(),
            name: name.into(),
            kind: kind.into(),
        };
        Self {
            format_version: FORMAT_VERSION,
            created_at: now,
            saved_at: 0,
            settings: Settings::default(),
            accounts: Vec::new(),
            categories: vec![
                cat("Salary", "income"),
                cat("Other income", "income"),
                cat("Housing", "expense"),
                cat("Groceries", "expense"),
                cat("Transport", "expense"),
                cat("Utilities", "expense"),
                cat("Eating out", "expense"),
                cat("Health", "expense"),
                cat("Other", "expense"),
            ],
            transactions: Vec::new(),
        }
    }

    pub fn upsert_account(&mut self, mut a: Account) -> Result<(), String> {
        a.name = clean_text(&a.name, 80, "Account name")?;
        if a.name.is_empty() {
            return Err("Account name is required".into());
        }
        if !ACCOUNT_KINDS.contains(&a.kind.as_str()) {
            return Err("Unknown account type".into());
        }
        a.currency = clean_currency(&a.currency)?;
        upsert(&mut self.accounts, a, |x| &x.id);
        Ok(())
    }

    pub fn delete_account(&mut self, id: &str) -> Result<(), String> {
        if self.transactions.iter().any(|t| t.account_id == id) {
            return Err(
                "This account has transactions. Delete them first, or archive the account.".into(),
            );
        }
        self.accounts.retain(|a| a.id != id);
        Ok(())
    }

    pub fn upsert_category(&mut self, mut c: Category) -> Result<(), String> {
        c.name = clean_text(&c.name, 60, "Category name")?;
        if c.name.is_empty() {
            return Err("Category name is required".into());
        }
        if !CATEGORY_KINDS.contains(&c.kind.as_str()) {
            return Err("Category type must be income or expense".into());
        }
        upsert(&mut self.categories, c, |x| &x.id);
        Ok(())
    }

    /// Removes a category; its transactions become uncategorised.
    pub fn delete_category(&mut self, id: &str) {
        self.categories.retain(|c| c.id != id);
        for t in &mut self.transactions {
            if t.category_id.as_deref() == Some(id) {
                t.category_id = None;
            }
        }
    }

    pub fn upsert_transaction(&mut self, mut t: Transaction) -> Result<(), String> {
        if !self.accounts.iter().any(|a| a.id == t.account_id) {
            return Err("Choose an account".into());
        }
        if let Some(cid) = &t.category_id {
            if cid.is_empty() {
                t.category_id = None;
            } else if !self.categories.iter().any(|c| &c.id == cid) {
                return Err("Unknown category".into());
            }
        }
        if !valid_date(&t.date) {
            return Err("Date must be YYYY-MM-DD".into());
        }
        t.payee = clean_text(&t.payee, 120, "Payee")?;
        t.memo = clean_text(&t.memo, 500, "Memo")?;
        upsert(&mut self.transactions, t, |x| &x.id);
        Ok(())
    }

    pub fn delete_transaction(&mut self, id: &str) {
        self.transactions.retain(|t| t.id != id);
    }

    pub fn update_settings(&mut self, mut s: Settings) -> Result<(), String> {
        if !(1..=120).contains(&s.auto_lock_minutes) {
            return Err("Auto-lock must be between 1 and 120 minutes".into());
        }
        s.default_currency = clean_currency(&s.default_currency)?;
        self.settings = s;
        Ok(())
    }
}

/// Replace the item with the same id, or append it with a fresh id when the
/// id is empty or unknown.
fn upsert<T>(list: &mut Vec<T>, mut item: T, id: impl Fn(&T) -> &String)
where
    T: IdMut,
{
    if let Some(pos) = list
        .iter()
        .position(|x| !id(&item).is_empty() && id(x) == id(&item))
    {
        list[pos] = item;
    } else {
        item.set_id(new_id());
        list.push(item);
    }
}

trait IdMut {
    fn set_id(&mut self, id: String);
}
macro_rules! impl_id {
    ($($t:ty),*) => {$(impl IdMut for $t { fn set_id(&mut self, id: String) { self.id = id; } })*};
}
impl_id!(Account, Category, Transaction);

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

fn clean_text(s: &str, max: usize, field: &str) -> Result<String, String> {
    let t: String = s
        .trim()
        .chars()
        .filter(|c| !c.is_control() || *c == '\n')
        .collect();
    if t.chars().count() > max {
        return Err(format!("{field} is too long (max {max} characters)"));
    }
    Ok(t)
}

fn clean_currency(s: &str) -> Result<String, String> {
    let c = s.trim().to_ascii_uppercase();
    if c.len() == 3 && c.chars().all(|ch| ch.is_ascii_uppercase()) {
        Ok(c)
    } else {
        Err("Currency must be a 3-letter code such as USD".into())
    }
}

fn valid_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let num = |r: std::ops::Range<usize>| s[r].parse::<u32>().ok();
    let (Some(y), Some(m), Some(d)) = (num(0..4), num(5..7), num(8..10)) else {
        return false;
    };
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    (1900..=9999).contains(&y) && d >= 1 && d <= days
}

/// Parse a decimal amount typed by the user ("-12.5", "1,234.56") into minor
/// units, without going through floating point.
pub fn parse_amount(s: &str) -> Result<i64, String> {
    let err = || "Enter an amount such as 12.34".to_string();
    let t: String = s
        .trim()
        .chars()
        .filter(|c| *c != ',' && *c != ' ')
        .collect();
    let (neg, t) = match t.strip_prefix('-') {
        Some(rest) => (true, rest.to_string()),
        None => (false, t.strip_prefix('+').unwrap_or(&t).to_string()),
    };
    let (whole, frac) = t.split_once('.').unwrap_or((&t, ""));
    if (whole.is_empty() && frac.is_empty())
        || frac.len() > 2
        || !whole.chars().all(|c| c.is_ascii_digit())
        || !frac.chars().all(|c| c.is_ascii_digit())
    {
        return Err(err());
    }
    let w: i64 = if whole.is_empty() {
        0
    } else {
        whole.parse().map_err(|_| err())?
    };
    let f: i64 = format!("{frac:0<2}").parse().map_err(|_| err())?;
    let v = w
        .checked_mul(100)
        .and_then(|x| x.checked_add(f))
        .ok_or_else(err)?;
    if v > 100_000_000_000_000 {
        return Err("Amount is too large".into());
    }
    Ok(if neg { -v } else { v })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn amounts() {
        assert_eq!(parse_amount("12.34"), Ok(1234));
        assert_eq!(parse_amount("-12.5"), Ok(-1250));
        assert_eq!(parse_amount("1,234"), Ok(123400));
        assert_eq!(parse_amount(".5"), Ok(50));
        assert_eq!(parse_amount("+7"), Ok(700));
        assert!(parse_amount("1.234").is_err());
        assert!(parse_amount("abc").is_err());
        assert!(parse_amount("").is_err());
        assert!(parse_amount("-").is_err());
        assert!(parse_amount("1e5").is_err());
    }

    #[test]
    fn dates() {
        assert!(valid_date("2024-02-29"));
        assert!(!valid_date("2023-02-29"));
        assert!(!valid_date("2024-13-01"));
        assert!(!valid_date("2024-1-01"));
    }

    #[test]
    fn upserts_and_deletes() {
        let mut v = Vault::new(1);
        let acct = Account {
            id: String::new(),
            name: " Main ".into(),
            kind: "checking".into(),
            currency: "eur".into(),
            opening_balance: 1000,
            archived: false,
        };
        v.upsert_account(acct).unwrap();
        let aid = v.accounts[0].id.clone();
        assert_eq!(v.accounts[0].name, "Main");
        assert_eq!(v.accounts[0].currency, "EUR");
        let cid = v.categories[0].id.clone();
        v.upsert_transaction(Transaction {
            id: String::new(),
            account_id: aid.clone(),
            date: "2026-01-02".into(),
            payee: "Shop".into(),
            memo: String::new(),
            amount: -500,
            category_id: Some(cid.clone()),
        })
        .unwrap();
        assert!(v.delete_account(&aid).is_err());
        v.delete_category(&cid);
        assert_eq!(v.transactions[0].category_id, None);
        let tid = v.transactions[0].id.clone();
        v.delete_transaction(&tid);
        v.delete_account(&aid).unwrap();
        assert!(v.accounts.is_empty());
    }
}
