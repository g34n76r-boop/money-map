//! The data kept inside the encrypted vault file.
//!
//! Money is stored as integer minor units (cents) so totals never drift the
//! way floating point does. Every struct wipes its contents from memory when
//! it is dropped.

use std::collections::HashMap;
use std::sync::LazyLock;

use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop};

/// Version of the JSON layout inside the age file. Bump on breaking changes.
pub const FORMAT_VERSION: u32 = 2;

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
    /// The planned monthly cashflow, drawn as the Sankey diagram.
    #[serde(default)]
    pub flows: Vec<Flow>,
    /// How the user has adjusted that diagram.
    #[serde(default)]
    pub cashflow_chart: CashflowChart,
    /// Dated payments in and out of the main accounts.
    #[serde(default)]
    pub schedule: Vec<ScheduleItem>,
    /// Figures recorded at each check-in.
    #[serde(default)]
    pub entries: Vec<Entry>,
    /// Individual non-essential purchases. Separate from the cashflow plan.
    #[serde(default)]
    pub expenses: Vec<Expense>,
    /// What the Pension tab works from. None until something is filled in.
    #[serde(default)]
    pub pension: Option<Pension>,
    /// The loans on the Mortgage tab.
    #[serde(default)]
    pub mortgages: Vec<Mortgage>,
    /// The other loans, on the Loans tab.
    #[serde(default)]
    pub loans: Vec<Loan>,
    /// Set in copies made with Backup, so that opening one makes a new file
    /// to work in and leaves the backup as it was.
    #[serde(default)]
    pub backup: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Settings {
    /// Lock after this many minutes without activity. 1..=120.
    pub auto_lock_minutes: u32,
    /// ISO 4217 code used when a new account doesn't name one.
    pub default_currency: String,
    /// How often to enter data: weekly, monthly or quarterly.
    #[serde(default = "default_check_in_every")]
    pub check_in_every: String,
    /// Weekly: 1 (Monday) to 7. Otherwise the day of the month, 1 to 31; in
    /// shorter months the last day is used.
    #[serde(default = "default_check_in_day")]
    pub check_in_day: u32,
    /// YYYY-MM-DD when Getting Started was finished; empty until then.
    #[serde(default)]
    pub setup_completed_on: String,
    /// Most to spend on non-essentials in a month, in minor units. 0 for no
    /// target.
    #[serde(default)]
    pub spending_target: i64,
    /// Chart colours the user picked. Anything not listed keeps the app's own.
    #[serde(default)]
    pub chart_colours: Vec<ChartColour>,
    /// Whether the starting spending categories have been added, so that ones
    /// the user removes stay removed.
    #[serde(default)]
    pub treats_added: bool,
    /// Whether first entries from before `invested_total` existed have been
    /// marked as totals.
    #[serde(default)]
    pub totals_marked: bool,
    /// Whether to show the Spending tab and its charts. New files ask in
    /// Getting Started; files from before it was optional keep it on.
    #[serde(default = "yes")]
    pub spending_tab: bool,
    /// The calculator tabs, off until the user turns them on.
    #[serde(default)]
    pub pension_tab: bool,
    #[serde(default)]
    pub mortgage_tab: bool,
    #[serde(default)]
    pub loans_tab: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct ChartColour {
    /// Which part of which chart, from `src/lib/colours.js`, such as
    /// `own-cash` or `pie-<category id>`.
    pub key: String,
    /// `#rrggbb`.
    pub colour: String,
}

fn default_check_in_every() -> String {
    "monthly".into()
}
fn default_check_in_day() -> u32 {
    1
}
fn yes() -> bool {
    true
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            auto_lock_minutes: 5,
            default_currency: "GBP".into(),
            check_in_every: default_check_in_every(),
            check_in_day: default_check_in_day(),
            setup_completed_on: String::new(),
            spending_target: 0,
            chart_colours: Vec::new(),
            treats_added: false,
            totals_marked: true,
            spending_tab: false,
            pension_tab: false,
            mortgage_tab: false,
            loans_tab: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Account {
    pub id: String,
    pub name: String,
    /// One of the kinds in `src/lib/rules.json`.
    pub kind: String,
    pub currency: String,
    pub archived: bool,
    /// Whether figures are recorded for this account at each check-in.
    #[serde(default = "yes")]
    pub tracked: bool,
    /// Record money invested as well as value, to work out the return.
    #[serde(default)]
    pub track_returns: bool,
    /// Has a schedule of payments in and out.
    #[serde(default)]
    pub main: bool,
    /// YYYY-MM-DD, or empty for accounts made by format 1.
    #[serde(default)]
    pub added_on: String,
    /// The investment category chosen for it. Empty to go by its kind.
    #[serde(default)]
    pub category_id: String,
    /// The user's reminder about this account, such as how they find its
    /// value. Belongs to the account, not to any one entry.
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Category {
    pub id: String,
    pub name: String,
    /// income or expense for cashflow headings, treat for non-essentials, or
    /// asset for investment categories. The built-in investment categories are
    /// listed here only once renamed, with their id from `rules.json`.
    pub kind: String,
    /// Picks its starting chart colour. Kept with the category so that
    /// removing one doesn't recolour the rest. None in older files.
    #[serde(default)]
    pub slot: Option<u32>,
}

/// A planned monthly movement of money.
#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Flow {
    pub id: String,
    /// income (category to account), spending (account to category) or
    /// transfer (account to account).
    pub kind: String,
    pub account_id: String,
    /// The income source or spending heading. None for transfers.
    pub category_id: Option<String>,
    /// Where a transfer goes. None otherwise.
    pub to_account_id: Option<String>,
    /// Minor units per month, always positive.
    pub amount: i64,
}

/// Changes to the look of the cashflow diagram, which the UI draws.
#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct CashflowChart {
    /// In pixels, or 0 for the app to choose.
    pub height: u32,
    /// Where money stops: "near" for one column after what feeds it, or
    /// "right" for the last column.
    pub ends: String,
    /// What colours the bands: "kind", "from", "to" or "plain".
    pub links: String,
    /// Figures on the labels: "amount", "percent", "both" or "none".
    pub values: String,
    pub label_size: u32,
    /// Only the boxes that have been changed.
    pub boxes: Vec<ChartBox>,
}

impl Default for CashflowChart {
    fn default() -> Self {
        Self {
            height: 0,
            ends: "near".into(),
            links: "kind".into(),
            values: "amount".into(),
            label_size: 14,
            boxes: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct ChartBox {
    /// The account or category it stands for.
    pub id: String,
    /// Across and down, in ten-thousandths of the space it can move in. None
    /// until it is moved.
    pub at: Option<[u32; 2]>,
    /// `#rrggbb`, or empty for the usual colour.
    pub colour: String,
    /// Side of the box the label is on, "hidden", or empty for automatic.
    pub label: String,
    /// How far the label was moved from there, in pixels.
    pub dx: i32,
    pub dy: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct ScheduleItem {
    pub id: String,
    pub account_id: String,
    pub name: String,
    /// Signed minor units: negative leaves the account, positive arrives.
    pub amount: i64,
    /// monthly or annual.
    pub frequency: String,
    /// Day of the month, 1 to 31.
    pub day: u32,
    /// 1 to 12 for annual items, 0 for monthly ones.
    pub month: u32,
    pub subscription: bool,
}

/// One account's figures at one check-in.
#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Entry {
    pub id: String,
    pub account_id: String,
    /// YYYY-MM-DD.
    pub date: String,
    /// Total value on that date in minor units. Negative for money owed.
    pub value: i64,
    /// Put in and taken out since the previous entry. Never negative, and
    /// zero for accounts that don't track returns.
    pub paid_in: i64,
    pub withdrawn: i64,
    /// Everything put in up to this date, when that is what the user gave.
    /// `paid_in` then follows from the entries before it.
    #[serde(default)]
    pub invested_total: Option<i64>,
}

/// One non-essential purchase.
#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Expense {
    pub id: String,
    /// YYYY-MM-DD.
    pub date: String,
    pub item: String,
    pub category_id: String,
    /// Minor units, always positive.
    pub amount: i64,
}

/// Details for the pension calculator, which itself runs in the UI. Money is in
/// pence, and percentages are in hundredths of a percent: 525 is 5.25%.
#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Pension {
    /// YYYY-MM-DD, or empty until it is given.
    pub born: String,
    pub retire_age: u32,
    /// The age the money should last to.
    pub last_age: u32,
    /// Yearly, before tax.
    pub salary: i64,
    /// "uk" or "scotland", for Income Tax.
    pub tax_region: String,
    /// State Pension forecast, a week.
    pub state_weekly: i64,
    /// How much of it to count on: 0 leaves it out of the forecast.
    #[serde(default = "default_state_share")]
    pub state_share: i64,
    /// Other pension income a year, such as a final salary pension.
    pub other_income: i64,
    pub other_from_age: u32,
    /// Yearly income wanted after tax. 0 to be told what the pots allow.
    pub target_income: i64,
    /// Take the tax-free cash at the start, instead of a bit at a time.
    pub lump_first: bool,
    pub inflation: i64,
    pub pay_growth: i64,
    /// Yearly growth of the pots after retiring, after charges.
    pub later_growth: i64,
    pub pots: Vec<PensionPot>,
}

fn default_state_share() -> i64 {
    10_000
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct PensionPot {
    pub name: String,
    pub provider: String,
    /// The account whose latest entry gives the value, or empty to use `value`.
    pub account_id: String,
    pub value: i64,
    /// "salary" (percent of pay), "band" (percent of qualifying earnings) or
    /// "amount" (pence a month).
    pub paid_by: String,
    /// Paid in by the person including tax relief, and by the employer.
    pub own: i64,
    pub employer: i64,
    pub funds: Vec<PensionFund>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct PensionFund {
    pub name: String,
    /// Share of the pot.
    pub share: i64,
    pub charge: i64,
    /// Expected yearly growth before charges.
    pub growth: i64,
    /// What the fund holds. Anything short of 100% is shown as other.
    pub shares: i64,
    pub bonds: i64,
    pub property: i64,
    pub cash: i64,
}

/// A loan for the mortgage calculator, in the same units as `Pension`.
#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Mortgage {
    pub name: String,
    pub lender: String,
    /// The account whose latest entry gives the balance, or empty to use
    /// `balance` and `balance_date`.
    pub account_id: String,
    /// Amount owed, always positive.
    pub balance: i64,
    pub balance_date: String,
    pub rate: i64,
    /// When the current rate ends, or empty if it runs to the end.
    pub rate_until: String,
    pub later_rate: i64,
    /// When the mortgage is due to be paid off.
    pub end_date: String,
    /// "repayment", "interest" or "part".
    pub kind: String,
    /// For "part", how much of the balance is interest-only.
    pub interest_only: i64,
    /// What the lender collects each month, to check the sums against. 0 if
    /// not given.
    pub payment: i64,
    pub overpay_monthly: i64,
    pub overpay_once: i64,
    pub overpay_once_on: String,
    /// Share of the balance that can be overpaid each year without a charge.
    pub overpay_allowance: i64,
    /// Early repayment charge while the current rate lasts.
    pub early_charge: i64,
    pub property_value: i64,
}

/// A loan other than a mortgage, such as car finance.
#[derive(Debug, Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop, PartialEq)]
pub struct Loan {
    /// Whether the rate is an APR, which includes interest on interest, or a
    /// plain yearly rate as mortgages use.
    pub apr: bool,
    pub details: Mortgage,
}

/// The kinds of account and the built-in investment categories, which the UI
/// reads from the same file.
#[derive(Deserialize)]
struct Rules {
    kinds: HashMap<String, Kind>,
    /// (id, name)
    groups: Vec<(String, String)>,
}
#[derive(Deserialize)]
struct Kind {
    /// Its recorded values are money owed, kept as negative numbers.
    #[serde(default)]
    debt: bool,
}
static RULES: LazyLock<Rules> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/lib/rules.json")).expect("rules.json is valid")
});

fn is_debt(kind: &str) -> bool {
    RULES.kinds.get(kind).is_some_and(|k| k.debt)
}
fn is_built_in(category: &str) -> bool {
    RULES.groups.iter().any(|(id, _)| id == category)
}

/// Spending categories to start from.
const TREATS: &[&str] = &[
    "Tech",
    "Travel",
    "Video games",
    "Clothing",
    "Eating out",
    "Hobbies",
    "Books and music",
    "Gifts",
];
const FLOW_KINDS: &[&str] = &["income", "spending", "transfer"];

impl Vault {
    pub fn new(now: u64) -> Self {
        let cat = |name: &str, kind: &str| Category {
            id: new_id(),
            name: name.into(),
            kind: kind.into(),
            slot: None,
        };
        let mut v = Self {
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
            flows: Vec::new(),
            cashflow_chart: CashflowChart::default(),
            schedule: Vec::new(),
            entries: Vec::new(),
            expenses: Vec::new(),
            pension: None,
            mortgages: Vec::new(),
            loans: Vec::new(),
            backup: false,
        };
        v.fill_slots();
        v.add_treats();
        v
    }

    /// The lowest colour slot no category of this kind has.
    fn free_slot(&self, kind: &str) -> Option<u32> {
        (0..).find(|n| {
            !self
                .categories
                .iter()
                .any(|c| c.kind == kind && c.slot == Some(*n))
        })
    }

    fn fill_slots(&mut self) {
        for i in 0..self.categories.len() {
            let c = &self.categories[i];
            // Built-in investment categories have colours of their own.
            if c.slot.is_none() && !is_built_in(&c.id) {
                self.categories[i].slot = self.free_slot(&c.kind);
            }
        }
    }

    fn add_treats(&mut self) {
        for name in TREATS {
            // Finds one the user already made, or adds it.
            let _ = self.category(name, "treat", "Category");
        }
        self.settings.treats_added = true;
    }

    /// Bring a vault read from an older file up to the current format. The
    /// new fields have already been filled with defaults by serde.
    pub fn upgrade(&mut self) {
        self.format_version = FORMAT_VERSION;
        self.fill_slots();
        if !self.settings.totals_marked {
            // An account's first entry holds everything put in until then.
            let mut seen: Vec<String> = Vec::new();
            for e in &mut self.entries {
                if !seen.contains(&e.account_id) {
                    seen.push(e.account_id.clone());
                    e.invested_total = (e.paid_in > 0).then_some(e.paid_in);
                }
            }
            self.settings.totals_marked = true;
        }
        if !self.settings.treats_added {
            self.add_treats();
        }
    }

    fn has_account(&self, id: &str) -> bool {
        self.accounts.iter().any(|a| a.id == id)
    }

    /// Currency and the date added are not the caller's to
    /// change: they are kept for an existing account and set for a new one.
    /// Moving between money owned and money owed turns the recorded values
    /// round if they have the wrong sign for the new kind.
    pub fn upsert_account(&mut self, mut a: Account) -> Result<(), String> {
        a.name = required_text(&a.name, 80, "Account name")?;
        a.note = clean_text(&a.note, 500, "Note")?;
        if !RULES.kinds.contains_key(&a.kind) {
            return Err("Unknown account type".into());
        }
        if !a.category_id.is_empty() && !self.has_asset_category(&a.category_id) {
            return Err("Choose a category from the list".into());
        }
        if let Some(old) = self.accounts.iter().find(|x| x.id == a.id) {
            a.currency = old.currency.clone();
            a.added_on = old.added_on.clone();
            if is_debt(&a.kind) != is_debt(&old.kind) {
                self.turn_entries(&a.id, is_debt(&a.kind));
            }
        } else {
            a.currency = self.settings.default_currency.clone();
            if !valid_date(&a.added_on) {
                return Err("Date must be YYYY-MM-DD".into());
            }
        }
        upsert(&mut self.accounts, a, |x| &x.id);
        Ok(())
    }

    fn turn_entries(&mut self, account_id: &str, debt: bool) {
        let mine = |e: &&mut Entry| e.account_id == account_id;
        // The latest entry decides for all, so that they keep their pattern.
        let latest = self.entries.iter_mut().rfind(mine).map_or(0, |e| e.value);
        if (debt && latest > 0) || (!debt && latest < 0) {
            for e in self.entries.iter_mut().filter(mine) {
                e.value = -e.value;
            }
        }
    }

    /// Delete an account with its planned flows and schedule. Refused once it
    /// has recorded history, which archiving keeps.
    pub fn delete_account(&mut self, id: &str) -> Result<(), String> {
        if self.entries.iter().any(|e| e.account_id == id) {
            return Err("This account has recorded history. Archive it instead.".into());
        }
        self.flows
            .retain(|f| f.account_id != id && f.to_account_id.as_deref() != Some(id));
        self.schedule.retain(|s| s.account_id != id);
        self.accounts.retain(|a| a.id != id);
        self.cashflow_chart.boxes.retain(|b| b.id != id);
        // The calculators fall back to the figure saved with the link.
        for p in self.pension.iter_mut().flat_map(|p| &mut p.pots) {
            if p.account_id == id {
                p.account_id.clear();
            }
        }
        let loans = self.loans.iter_mut().map(|l| &mut l.details);
        for m in self.mortgages.iter_mut().chain(loans) {
            if m.account_id == id {
                m.account_id.clear();
            }
        }
        Ok(())
    }

    /// Put the accounts in the order of `ids`, which must name each of them
    /// exactly once.
    pub fn reorder_accounts(&mut self, ids: &[String]) -> Result<(), String> {
        let mut sorted: Vec<&String> = ids.iter().collect();
        sorted.sort();
        sorted.dedup();
        if sorted.len() != self.accounts.len() || !ids.iter().all(|i| self.has_account(i)) {
            return Err("The account list has changed. Try again.".into());
        }
        self.accounts
            .sort_by_key(|a| ids.iter().position(|i| *i == a.id));
        Ok(())
    }

    /// `name` is the income source or spending heading; it is ignored for
    /// transfers. A heading that doesn't exist yet is created.
    pub fn upsert_flow(&mut self, mut f: Flow, name: &str) -> Result<(), String> {
        if !FLOW_KINDS.contains(&f.kind.as_str()) {
            return Err("Unknown kind of flow".into());
        }
        if !self.has_account(&f.account_id) {
            return Err("Choose an account".into());
        }
        sane_amount(f.amount)?;
        if f.amount <= 0 {
            return Err("Enter a monthly amount above zero".into());
        }
        if f.kind == "transfer" {
            f.category_id = None;
            let to = f.to_account_id.clone().unwrap_or_default();
            if !self.has_account(&to) {
                return Err("Choose where the money goes".into());
            }
            if self.reaches(&to, &f.account_id, &f.id) {
                return Err(
                    "That would send money round in a circle. Enter only the net amount, in one direction."
                        .into(),
                );
            }
        } else {
            f.to_account_id = None;
            let kind = if f.kind == "income" {
                "income"
            } else {
                "expense"
            };
            f.category_id = Some(self.category(name, kind, "Name")?);
        }
        upsert(&mut self.flows, f, |x| &x.id);
        Ok(())
    }

    /// The id of the category with this name, created if there isn't one.
    fn category(&mut self, name: &str, kind: &str, field: &str) -> Result<String, String> {
        let name = required_text(name, 60, field)?;
        if let Some(c) = self
            .categories
            .iter()
            .find(|c| c.kind == kind && c.name.to_lowercase() == name.to_lowercase())
        {
            return Ok(c.id.clone());
        }
        let id = new_id();
        self.categories.push(Category {
            id: id.clone(),
            name,
            kind: kind.into(),
            slot: self.free_slot(kind),
        });
        Ok(id)
    }

    fn has_asset_category(&self, id: &str) -> bool {
        is_built_in(id)
            || self
                .categories
                .iter()
                .any(|c| c.kind == "asset" && c.id == id)
    }

    /// Add an investment (asset) or spending (treat) category, or rename one.
    pub fn save_category(&mut self, id: &str, name: &str, kind: &str) -> Result<(), String> {
        if kind != "asset" && kind != "treat" {
            return Err("Unknown kind of category".into());
        }
        let name = required_text(name, 60, "Category")?;
        let built_in = |i: &str| kind == "asset" && is_built_in(i);
        let listed = |i: &str| self.categories.iter().any(|c| c.kind == kind && c.id == i);
        if !id.is_empty() && !built_in(id) && !listed(id) {
            return Err("That category no longer exists".into());
        }
        let same = |n: &str| n.to_lowercase() == name.to_lowercase();
        let taken = self
            .categories
            .iter()
            .any(|c| c.kind == kind && c.id != id && same(&c.name))
            || (kind == "asset"
                && RULES
                    .groups
                    .iter()
                    .any(|(b, n)| b != id && !listed(b) && same(n)));
        if taken {
            return Err(format!("You already have a category called {name}"));
        }
        if let Some(c) = self
            .categories
            .iter_mut()
            .find(|c| c.kind == kind && c.id == id)
        {
            c.name = name;
        } else {
            self.categories.push(Category {
                id: if id.is_empty() { new_id() } else { id.into() },
                name,
                kind: kind.into(),
                slot: if id.is_empty() {
                    self.free_slot(kind)
                } else {
                    None
                },
            });
        }
        Ok(())
    }

    /// Remove an investment or spending category, moving whatever is in it to
    /// `move_to`. Built-in investment categories always stay.
    pub fn delete_category(&mut self, id: &str, move_to: &str) -> Result<(), String> {
        let Some(kind) = self
            .categories
            .iter()
            .find(|c| c.id == id && (c.kind == "asset" || c.kind == "treat"))
            .map(|c| c.kind.clone())
        else {
            return Err("That category no longer exists".into());
        };
        if is_built_in(id) {
            return Err("This category can be renamed but not removed".into());
        }
        let target_ok = move_to != id
            && if kind == "asset" {
                self.has_asset_category(move_to)
            } else {
                self.categories
                    .iter()
                    .any(|c| c.kind == "treat" && c.id == move_to)
            };
        let used = self.accounts.iter().any(|a| a.category_id == id)
            || self.expenses.iter().any(|x| x.category_id == id);
        if used && !target_ok {
            return Err("Choose a category to move its records to".into());
        }
        for a in self.accounts.iter_mut().filter(|a| a.category_id == id) {
            a.category_id = move_to.into();
        }
        for x in self.expenses.iter_mut().filter(|x| x.category_id == id) {
            x.category_id = move_to.into();
        }
        let colour = format!("{}-{id}", if kind == "asset" { "own" } else { "pie" });
        self.settings.chart_colours.retain(|c| c.key != colour);
        self.categories.retain(|c| c.id != id);
        Ok(())
    }

    /// Whether transfers other than `skip` lead from one account to another.
    fn reaches(&self, from: &str, to: &str, skip: &str) -> bool {
        let mut seen: Vec<&str> = Vec::new();
        let mut queue = vec![from];
        while let Some(at) = queue.pop() {
            if at == to {
                return true;
            }
            if seen.contains(&at) {
                continue;
            }
            seen.push(at);
            queue.extend(
                self.flows
                    .iter()
                    .filter(|f| f.account_id == at && (skip.is_empty() || f.id != skip))
                    .filter_map(|f| f.to_account_id.as_deref()),
            );
        }
        false
    }

    pub fn delete_flow(&mut self, id: &str) {
        self.flows.retain(|f| f.id != id);
    }

    pub fn save_cashflow_chart(&mut self, mut c: CashflowChart) -> Result<(), String> {
        if c.height != 0 && !(200..=2000).contains(&c.height) {
            return Err("Choose a chart height between 200 and 2000".into());
        }
        if !(10..=20).contains(&c.label_size) {
            return Err("Choose a label size between 10 and 20".into());
        }
        if !["right", "near"].contains(&c.ends.as_str())
            || !["kind", "from", "to", "plain"].contains(&c.links.as_str())
            || !["amount", "percent", "both", "none"].contains(&c.values.as_str())
        {
            return Err("Unknown chart option".into());
        }
        // Boxes can go from the plan while the chart is being adjusted.
        c.boxes.retain(|b| {
            self.accounts.iter().any(|a| a.id == b.id)
                || self.categories.iter().any(|x| x.id == b.id)
        });
        for (i, b) in c.boxes.iter().enumerate() {
            let ok = b.at.is_none_or(|at| at.iter().all(|v| *v <= 10_000))
                && (b.colour.is_empty() || valid_colour(&b.colour))
                && ["", "left", "right", "above", "below", "hidden"].contains(&b.label.as_str())
                && [b.dx, b.dy].iter().all(|v| (-5000..=5000).contains(v))
                && c.boxes[..i].iter().all(|o| o.id != b.id);
            if !ok {
                return Err("That change to the chart isn't valid".into());
            }
        }
        self.cashflow_chart = c;
        Ok(())
    }

    pub fn upsert_schedule_item(&mut self, mut s: ScheduleItem) -> Result<(), String> {
        if !self.has_account(&s.account_id) {
            return Err("Choose an account".into());
        }
        s.name = required_text(&s.name, 80, "Name")?;
        sane_amount(s.amount)?;
        if s.amount == 0 {
            return Err("Enter an amount above zero".into());
        }
        if !(1..=31).contains(&s.day) {
            return Err("Day must be between 1 and 31".into());
        }
        match s.frequency.as_str() {
            "monthly" => s.month = 0,
            "annual" if (1..=12).contains(&s.month) => {}
            "annual" => return Err("Choose the month it is paid".into()),
            _ => return Err("Choose monthly or annual".into()),
        }
        upsert(&mut self.schedule, s, |x| &x.id);
        Ok(())
    }

    pub fn delete_schedule_item(&mut self, id: &str) {
        self.schedule.retain(|s| s.id != id);
    }

    /// Record, replace and remove check-ins, all or none of them. A second one
    /// for the same account and date replaces the first.
    pub fn save_entries(&mut self, list: Vec<Entry>, remove: &[String]) -> Result<(), String> {
        let before = self.entries.clone();
        let done = self.put_entries(list, remove);
        if done.is_err() {
            self.entries = before;
        }
        done
    }

    fn put_entries(&mut self, list: Vec<Entry>, remove: &[String]) -> Result<(), String> {
        self.entries.retain(|e| !remove.contains(&e.id));
        for mut e in list {
            let Some(account) = self.accounts.iter().find(|a| a.id == e.account_id) else {
                return Err("Choose an account".into());
            };
            if !valid_date(&e.date) {
                return Err("Date must be YYYY-MM-DD".into());
            }
            for v in [
                e.value,
                e.paid_in,
                e.withdrawn,
                e.invested_total.unwrap_or(0),
            ] {
                sane_amount(v)?;
            }
            if e.paid_in < 0 || e.withdrawn < 0 || e.invested_total.is_some_and(|t| t < 0) {
                return Err(
                    "Money put in and taken out can't be negative. If you took money out, enter it as withdrawn."
                        .into(),
                );
            }
            if !account.track_returns {
                e.paid_in = 0;
                e.withdrawn = 0;
                e.invested_total = None;
            }
            self.entries
                .retain(|x| x.id == e.id || x.account_id != e.account_id || x.date != e.date);
            upsert(&mut self.entries, e, |x| &x.id);
        }
        self.entries.sort_by(|a, b| a.date.cmp(&b.date));
        self.settle()
    }

    /// Work out `paid_in` for entries that gave a total, from the entries
    /// before them, so that adding older ones never counts money twice.
    /// The UI does the same in settle() in `src/lib/finance.js`, and both are
    /// tested against `tests/settle-cases.json`.
    fn settle(&mut self) -> Result<(), String> {
        for a in &self.accounts {
            let mut sum = 0;
            for e in self.entries.iter_mut().filter(|e| e.account_id == a.id) {
                if let Some(total) = e.invested_total {
                    if total < sum {
                        return Err(format!(
                            "The total invested in {} by {} is less than what was invested before that date",
                            a.name, e.date
                        ));
                    }
                    e.paid_in = total - sum;
                }
                sum += e.paid_in;
            }
        }
        Ok(())
    }

    /// Record a non-essential purchase under the category called `category`.
    pub fn upsert_expense(&mut self, mut x: Expense, category: &str) -> Result<(), String> {
        if !valid_date(&x.date) {
            return Err("Date must be YYYY-MM-DD".into());
        }
        x.item = required_text(&x.item, 120, "Item")?;
        sane_amount(x.amount)?;
        if x.amount <= 0 {
            return Err("Enter an amount above zero".into());
        }
        x.category_id = self.category(category, "treat", "Category")?;
        upsert(&mut self.expenses, x, |x| &x.id);
        self.expenses.sort_by(|a, b| a.date.cmp(&b.date));
        Ok(())
    }

    pub fn delete_expense(&mut self, id: &str) {
        self.expenses.retain(|x| x.id != id);
    }

    pub fn save_pension(&mut self, mut p: Pension) -> Result<(), String> {
        optional_date(&p.born)?;
        if !(18..=100).contains(&p.retire_age) {
            return Err("Retirement age must be between 18 and 100".into());
        }
        if !(p.retire_age + 1..=120).contains(&p.last_age) {
            return Err("The money must last to an age after you retire, up to 120".into());
        }
        if !(18..=120).contains(&p.other_from_age) {
            return Err("Choose a valid age for the other income".into());
        }
        if !["uk", "scotland"].contains(&p.tax_region.as_str()) {
            return Err("Choose a tax region".into());
        }
        for v in [p.salary, p.state_weekly, p.other_income, p.target_income] {
            plain_amount(v)?;
        }
        for v in [p.inflation, p.pay_growth, p.later_growth] {
            growth(v)?;
        }
        share(p.state_share)?;
        if p.pots.len() > 50 {
            return Err("Too many pensions".into());
        }
        for pot in &mut p.pots {
            pot.name = required_text(&pot.name, 60, "Pension name")?;
            pot.provider = clean_text(&pot.provider, 60, "Provider")?;
            self.optional_account(&pot.account_id)?;
            plain_amount(pot.value)?;
            match pot.paid_by.as_str() {
                "salary" | "band" => {
                    share(pot.own)?;
                    share(pot.employer)?;
                }
                "amount" => {
                    plain_amount(pot.own)?;
                    plain_amount(pot.employer)?;
                }
                _ => return Err("Choose how the pension is paid into".into()),
            }
            if pot.funds.len() > 50 {
                return Err("Too many funds".into());
            }
            for f in &mut pot.funds {
                f.name = required_text(&f.name, 80, "Fund name")?;
                growth(f.growth)?;
                for v in [f.share, f.charge, f.shares, f.bonds, f.property, f.cash] {
                    share(v)?;
                }
            }
        }
        self.pension = Some(p);
        Ok(())
    }

    pub fn save_mortgages(&mut self, mut list: Vec<Mortgage>) -> Result<(), String> {
        if list.len() > 50 {
            return Err("Too many mortgages".into());
        }
        for m in &mut list {
            self.check_loan(m)?;
        }
        self.mortgages = list;
        Ok(())
    }

    pub fn save_loans(&mut self, mut list: Vec<Loan>) -> Result<(), String> {
        if list.len() > 50 {
            return Err("Too many loans".into());
        }
        for l in &mut list {
            self.check_loan(&mut l.details)?;
        }
        self.loans = list;
        Ok(())
    }

    fn check_loan(&self, m: &mut Mortgage) -> Result<(), String> {
        m.name = required_text(&m.name, 60, "Loan name")?;
        m.lender = clean_text(&m.lender, 60, "Lender")?;
        self.optional_account(&m.account_id)?;
        if !valid_date(&m.balance_date) || !valid_date(&m.end_date) {
            return Err("Date must be YYYY-MM-DD".into());
        }
        optional_date(&m.rate_until)?;
        optional_date(&m.overpay_once_on)?;
        if !["repayment", "interest", "part"].contains(&m.kind.as_str()) {
            return Err("Choose repayment, interest-only or part and part".into());
        }
        for v in [
            m.balance,
            m.interest_only,
            m.payment,
            m.overpay_monthly,
            m.overpay_once,
            m.property_value,
        ] {
            plain_amount(v)?;
        }
        for v in [m.rate, m.later_rate, m.overpay_allowance, m.early_charge] {
            share(v)?;
        }
        Ok(())
    }

    fn optional_account(&self, id: &str) -> Result<(), String> {
        if id.is_empty() || self.has_account(id) {
            Ok(())
        } else {
            Err("Unknown account".into())
        }
    }

    /// Changing the currency relabels accounts that used the old one. It does
    /// not convert amounts.
    pub fn update_settings(&mut self, mut s: Settings) -> Result<(), String> {
        if !(1..=120).contains(&s.auto_lock_minutes) {
            return Err("Auto-lock must be between 1 and 120 minutes".into());
        }
        s.default_currency = clean_currency(&s.default_currency)?;
        let last_day = match s.check_in_every.as_str() {
            "weekly" => 7,
            "monthly" | "quarterly" => 31,
            _ => return Err("Choose weekly, monthly or quarterly".into()),
        };
        if !(1..=last_day).contains(&s.check_in_day) {
            return Err("Choose a valid day for entering data".into());
        }
        sane_amount(s.spending_target)?;
        if s.spending_target < 0 {
            return Err("The spending target can't be negative".into());
        }
        if !s.setup_completed_on.is_empty() && !valid_date(&s.setup_completed_on) {
            return Err("Date must be YYYY-MM-DD".into());
        }
        if s.chart_colours.len() > 500 {
            return Err("Too many chart colours".into());
        }
        // Both end up in the page's styles, so allow nothing unexpected.
        for (i, c) in s.chart_colours.iter().enumerate() {
            let key_ok = (1..=60).contains(&c.key.len())
                && c.key
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-');
            if !key_ok
                || !valid_colour(&c.colour)
                || s.chart_colours[..i].iter().any(|o| o.key == c.key)
            {
                return Err("Choose a valid chart colour".into());
            }
        }
        for a in &mut self.accounts {
            if a.currency == self.settings.default_currency {
                a.currency = s.default_currency.clone();
            }
        }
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
impl_id!(Account, Flow, ScheduleItem, Entry, Expense);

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

fn required_text(s: &str, max: usize, field: &str) -> Result<String, String> {
    let t = clean_text(s, max, field)?;
    if t.is_empty() {
        return Err(format!("{field} is required"));
    }
    Ok(t)
}

fn clean_currency(s: &str) -> Result<String, String> {
    let c = s.trim().to_ascii_uppercase();
    if c.len() == 3 && c.chars().all(|ch| ch.is_ascii_uppercase()) {
        Ok(c)
    } else {
        Err("Currency must be a 3-letter code such as GBP".into())
    }
}

fn optional_date(s: &str) -> Result<(), String> {
    if s.is_empty() || valid_date(s) {
        Ok(())
    } else {
        Err("Date must be YYYY-MM-DD".into())
    }
}

/// An amount for the calculators: not negative, and at most £1 billion.
fn plain_amount(v: i64) -> Result<(), String> {
    if (0..=100_000_000_000).contains(&v) {
        Ok(())
    } else {
        Err("Enter an amount between 0 and 1,000,000,000".into())
    }
}

/// A percentage from 0 to 100, in hundredths.
fn share(v: i64) -> Result<(), String> {
    if (0..=10_000).contains(&v) {
        Ok(())
    } else {
        Err("Enter a percentage between 0 and 100".into())
    }
}

/// A yearly rate of growth, in hundredths of a percent.
fn growth(v: i64) -> Result<(), String> {
    if (-2_000..=3_000).contains(&v) {
        Ok(())
    } else {
        Err("Enter a growth rate between -20% and 30%".into())
    }
}

/// `#rrggbb`, and nothing else that could end up in the page's styles.
fn valid_colour(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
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

/// Any amount of money: at most a trillion pounds either way, so that totals
/// can't overflow.
fn sane_amount(v: i64) -> Result<(), String> {
    if (-100_000_000_000_000..=100_000_000_000_000).contains(&v) {
        Ok(())
    } else {
        Err("Amount is too large".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn huge_amounts_are_refused() {
        let (mut v, ids) = vault_with(&["A"]);
        assert!(put(&mut v, entry(&ids[0], "2026-01-01", i64::MAX, 0)).is_err());
        assert!(put(&mut v, entry(&ids[0], "2026-01-01", i64::MIN, 0)).is_err());
        assert!(v.entries.is_empty());
    }

    #[test]
    fn dates() {
        assert!(valid_date("2024-02-29"));
        assert!(!valid_date("2023-02-29"));
        assert!(!valid_date("2024-13-01"));
        assert!(!valid_date("2024-1-01"));
    }

    fn account(name: &str) -> Account {
        Account {
            id: String::new(),
            name: name.into(),
            kind: "checking".into(),
            currency: String::new(),
            archived: false,
            tracked: true,
            track_returns: false,
            main: true,
            added_on: "2026-01-01".into(),
            category_id: String::new(),
            note: String::new(),
        }
    }

    fn vault_with(names: &[&str]) -> (Vault, Vec<String>) {
        let mut v = Vault::new(1);
        for n in names {
            v.upsert_account(account(n)).unwrap();
        }
        let ids = v.accounts.iter().map(|a| a.id.clone()).collect();
        (v, ids)
    }

    fn transfer(from: &str, to: &str) -> Flow {
        Flow {
            id: String::new(),
            kind: "transfer".into(),
            account_id: from.into(),
            category_id: None,
            to_account_id: Some(to.into()),
            amount: 100,
        }
    }

    fn entry(account: &str, date: &str, value: i64, paid_in: i64) -> Entry {
        Entry {
            id: String::new(),
            account_id: account.into(),
            date: date.into(),
            value,
            paid_in,
            withdrawn: 0,
            invested_total: None,
        }
    }
    fn put(v: &mut Vault, e: Entry) -> Result<(), String> {
        v.save_entries(vec![e], &[])
    }

    #[test]
    fn accounts_keep_history_and_fixed_fields() {
        let (mut v, ids) = vault_with(&[" Main ", "Shares"]);
        assert_eq!(v.accounts[0].name, "Main");
        assert_eq!(v.accounts[0].currency, "GBP");
        let mut a = v.accounts[0].clone();
        a.currency = "XXX".into();
        v.upsert_account(a).unwrap();
        assert_eq!(v.accounts[0].currency, "GBP");

        v.upsert_flow(transfer(&ids[0], &ids[1]), "").unwrap();
        put(&mut v, entry(&ids[0], "2026-01-02", 5, 0)).unwrap();
        assert!(v.delete_account(&ids[0]).is_err());
        v.delete_account(&ids[1]).unwrap();
        assert!(v.flows.is_empty());
    }

    #[test]
    fn changing_to_a_debt_turns_the_values_round() {
        let (mut v, ids) = vault_with(&["Card", "Main"]);
        put(&mut v, entry(&ids[0], "2026-01-01", -20, 0)).unwrap();
        put(&mut v, entry(&ids[0], "2026-02-01", 500, 0)).unwrap();
        put(&mut v, entry(&ids[1], "2026-02-01", 900, 0)).unwrap();
        let values = |v: &Vault| -> Vec<i64> { v.entries.iter().map(|e| e.value).collect() };
        let set = |v: &mut Vault, kind: &str| {
            let mut a = v.accounts[0].clone();
            a.kind = kind.into();
            v.upsert_account(a).unwrap();
        };
        set(&mut v, "savings");
        assert_eq!(values(&v), [-20, 500, 900]);
        set(&mut v, "credit");
        assert_eq!(values(&v), [20, -500, 900]);
        set(&mut v, "loan");
        assert_eq!(values(&v), [20, -500, 900]);
        set(&mut v, "checking");
        assert_eq!(values(&v), [-20, 500, 900]);
        // Already recorded as owed: nothing to turn round.
        put(&mut v, entry(&ids[0], "2026-03-01", -700, 0)).unwrap();
        set(&mut v, "credit");
        assert_eq!(values(&v), [-20, 500, 900, -700]);
    }

    #[test]
    fn flows_reuse_headings_and_refuse_circles() {
        let (mut v, ids) = vault_with(&["A", "B", "C"]);
        let before = v.categories.len();
        let mut f = transfer(&ids[0], "");
        f.kind = "income".into();
        v.upsert_flow(f.clone(), "salary").unwrap();
        assert_eq!(v.categories.len(), before);
        f.kind = "spending".into();
        v.upsert_flow(f, "Dog").unwrap();
        assert_eq!(v.categories.len(), before + 1);

        v.upsert_flow(transfer(&ids[0], &ids[1]), "").unwrap();
        v.upsert_flow(transfer(&ids[1], &ids[2]), "").unwrap();
        assert!(v.upsert_flow(transfer(&ids[2], &ids[0]), "").is_err());
        assert!(v.upsert_flow(transfer(&ids[0], &ids[0]), "").is_err());
        // Reversing an existing transfer is fine: it replaces itself.
        let mut back = transfer(&ids[2], &ids[1]);
        back.id = v.flows.last().unwrap().id.clone();
        v.upsert_flow(back, "").unwrap();
    }

    #[test]
    fn schedule_rules() {
        let (mut v, ids) = vault_with(&["A"]);
        let item = |frequency: &str, day, month| ScheduleItem {
            id: String::new(),
            account_id: ids[0].clone(),
            name: "Music".into(),
            amount: -999,
            frequency: frequency.into(),
            day,
            month,
            subscription: true,
        };
        v.upsert_schedule_item(item("monthly", 31, 4)).unwrap();
        assert_eq!(v.schedule[0].month, 0);
        v.upsert_schedule_item(item("annual", 1, 4)).unwrap();
        assert!(v.upsert_schedule_item(item("annual", 1, 0)).is_err());
        assert!(v.upsert_schedule_item(item("monthly", 32, 0)).is_err());
        assert!(v.upsert_schedule_item(item("daily", 1, 0)).is_err());
    }

    #[test]
    fn entries_replace_same_day_and_stay_sorted() {
        let (mut v, ids) = vault_with(&["A"]);
        v.accounts[0].track_returns = true;
        put(&mut v, entry(&ids[0], "2026-02-01", 200, 50)).unwrap();
        put(&mut v, entry(&ids[0], "2026-01-01", 100, 100)).unwrap();
        put(&mut v, entry(&ids[0], "2026-02-01", 250, 60)).unwrap();
        let got: Vec<_> = v.entries.iter().map(|e| (e.value, e.paid_in)).collect();
        assert_eq!(got, [(100, 100), (250, 60)]);
        assert!(put(&mut v, entry(&ids[0], "2026-03-01", 1, -1)).is_err());
        v.accounts[0].track_returns = false;
        put(&mut v, entry(&ids[0], "2026-03-01", 1, 9)).unwrap();
        assert_eq!(v.entries[2].paid_in, 0);
    }

    #[test]
    fn notes_stay_with_the_account() {
        let (mut v, ids) = vault_with(&["Main"]);
        let mut a = v.accounts[0].clone();
        a.note = "  Lowest balance\nbefore payday \n".into();
        v.upsert_account(a.clone()).unwrap();
        v.save_entries(vec![entry(&ids[0], "2026-01-31", 100, 0)], &[])
            .unwrap();
        assert_eq!(v.accounts[0].note, "Lowest balance\nbefore payday");
        let json = serde_json::to_string(&v).unwrap();
        assert_eq!(serde_json::from_str::<Vault>(&json).unwrap(), v);

        a.note = "é".repeat(500);
        v.upsert_account(a.clone()).unwrap();
        a.note.push('é');
        assert!(v.upsert_account(a.clone()).is_err());
        a.note.clear();
        v.upsert_account(a).unwrap();
        assert_eq!(v.accounts[0].note, "");
    }

    #[test]
    fn reorder_needs_every_account_once() {
        let (mut v, ids) = vault_with(&["A", "B"]);
        let (a, b) = (ids[0].clone(), ids[1].clone());
        assert!(v.reorder_accounts(&[a.clone()]).is_err());
        assert!(v.reorder_accounts(&[a.clone(), a.clone()]).is_err());
        v.reorder_accounts(&[b, a]).unwrap();
        assert_eq!(v.accounts[0].name, "B");
    }

    #[test]
    fn older_entries_never_count_money_twice() {
        let (mut v, ids) = vault_with(&["A", "B"]);
        for a in &mut v.accounts {
            a.track_returns = true;
        }
        let total = |date: &str, t: i64| {
            let mut e = entry(&ids[0], date, 1, 0);
            e.invested_total = Some(t);
            e
        };
        let paid = |v: &Vault| -> Vec<i64> {
            let mine = v.entries.iter().filter(|e| e.account_id == ids[0]);
            mine.map(|e| e.paid_in).collect()
        };
        put(&mut v, entry(&ids[1], "2025-01-01", 1, 700)).unwrap();
        put(&mut v, total("2026-12-01", 1000)).unwrap();
        // Older figures added afterwards, in one go and out of order.
        v.save_entries(
            vec![
                total("2026-11-01", 800),
                total("2026-09-01", 500),
                entry(&ids[0], "2026-10-01", 1, 100),
            ],
            &[],
        )
        .unwrap();
        assert_eq!(paid(&v), [500, 100, 200, 200]);
        // A total that can't be right changes nothing at all.
        let before = v.entries.clone();
        let bad = vec![
            entry(&ids[0], "2026-08-01", 1, 5),
            total("2026-10-15", 2000),
        ];
        assert!(v.save_entries(bad, &[]).is_err());
        assert_eq!(v.entries, before);
        // Removing one leaves the later totals as they were given.
        let sept = before.iter().find(|e| e.date == "2026-09-01").unwrap();
        v.save_entries(vec![], &[sept.id.clone()]).unwrap();
        assert_eq!(paid(&v), [100, 700, 200]);
        assert_eq!(v.entries[0].paid_in, 700, "other accounts are left alone");
    }

    #[test]
    fn first_entries_in_older_files_become_totals() {
        let (mut v, ids) = vault_with(&["A"]);
        v.accounts[0].track_returns = true;
        put(&mut v, entry(&ids[0], "2026-01-01", 1, 100)).unwrap();
        put(&mut v, entry(&ids[0], "2026-02-01", 1, 50)).unwrap();
        v.settings.totals_marked = false;
        v.upgrade();
        let totals = |v: &Vault| -> Vec<_> { v.entries.iter().map(|e| e.invested_total).collect() };
        assert_eq!(totals(&v), [Some(100), None]);
        // Only once: a first entry given as "this month" later stays that way.
        v.entries[0].invested_total = None;
        v.upgrade();
        assert_eq!(totals(&v), [None, None]);
    }

    #[test]
    fn settings_rules() {
        let (mut v, _) = vault_with(&["A"]);
        let mut s = v.settings.clone();
        s.default_currency = "eur".into();
        v.update_settings(s.clone()).unwrap();
        assert_eq!(v.accounts[0].currency, "EUR");
        s.check_in_every = "weekly".into();
        s.check_in_day = 8;
        assert!(v.update_settings(s).is_err());
    }

    /// Turning the Spending tab off only hides it.
    #[test]
    fn spending_tab_keeps_expenses() {
        let mut v = Vault::new(1);
        assert!(!v.settings.spending_tab);
        let mut s = v.settings.clone();
        s.spending_tab = true;
        s.spending_target = 20_000;
        v.update_settings(s.clone()).unwrap();
        let category_id = v.category("Tech", "treat", "Category").unwrap();
        v.expenses.push(Expense {
            id: new_id(),
            date: "2026-12-30".into(),
            item: "Headphones".into(),
            category_id,
            amount: 5_000,
        });
        s.spending_tab = false;
        v.update_settings(s).unwrap();
        let json = serde_json::to_string(&v).unwrap();
        let v: Vault = serde_json::from_str(&json).unwrap();
        assert!(!v.settings.spending_tab);
        assert_eq!((v.expenses.len(), v.settings.spending_target), (1, 20_000));
    }

    #[test]
    fn chart_colours_must_be_plain_hex() {
        let mut v = Vault::new(1);
        let with = |list: &[(&str, &str)]| {
            let mut s = Settings::default();
            s.chart_colours = list
                .iter()
                .map(|(k, c)| ChartColour {
                    key: (*k).into(),
                    colour: (*c).into(),
                })
                .collect();
            s
        };
        v.update_settings(with(&[("own-cash", "#12aBff"), ("pie-1f", "#000000")]))
            .unwrap();
        assert_eq!(v.settings.chart_colours.len(), 2);
        for bad in [
            &[("own-cash", "red")][..],
            &[("own-cash", "#12345")],
            &[("own-cash", "#\u{e9}\u{e9}\u{e9}")],
            &[("own cash;", "#123456")],
            &[("", "#123456")],
            &[("own-cash", "#123456"), ("own-cash", "#654321")],
        ] {
            assert!(v.update_settings(with(bad)).is_err(), "{bad:?}");
        }
        assert_eq!(v.settings.chart_colours.len(), 2);
    }

    #[test]
    fn expenses_share_categories_and_stay_sorted() {
        let mut v = Vault::new(1);
        let before = v.categories.len();
        let x = |date: &str, amount| Expense {
            id: String::new(),
            date: date.into(),
            item: " Headphones ".into(),
            category_id: String::new(),
            amount,
        };
        v.upsert_expense(x("2026-02-01", 5000), "Tech").unwrap();
        v.upsert_expense(x("2026-01-01", 900), "tech ").unwrap();
        assert_eq!(v.categories.len(), before, "Tech is there to start with");
        assert_eq!(v.expenses[0].date, "2026-01-01");
        assert_eq!(v.expenses[0].item, "Headphones");
        // Same name as a cashflow heading, but kept apart from it.
        v.upsert_expense(x("2026-01-02", 1), "Transport").unwrap();
        assert_eq!(v.categories.len(), before + 1);
        assert!(v.upsert_expense(x("2026-01-01", 0), "Tech").is_err());
        assert!(v.upsert_expense(x("2026-01-01", 5), " ").is_err());
        assert!(v.upsert_expense(x("1 May", 5), "Tech").is_err());
        let id = v.expenses[0].id.clone();
        v.delete_expense(&id);
        assert_eq!(v.expenses.len(), 2);
    }

    #[test]
    fn categories_can_be_renamed_and_removed() {
        let (mut v, _) = vault_with(&["A"]);
        let find = |v: &Vault, name: &str| {
            let c = v
                .categories
                .iter()
                .find(|c| c.name == name && c.kind != "expense");
            c.map(|c| c.id.clone()).unwrap_or_default()
        };
        // Spending: rename, refuse a duplicate, then move the records out.
        let x = Expense {
            id: String::new(),
            date: "2026-01-01".into(),
            item: "Cable".into(),
            category_id: String::new(),
            amount: 5,
        };
        v.upsert_expense(x, "Tech").unwrap();
        let (tech, gifts) = (find(&v, "Tech"), find(&v, "Gifts"));
        v.save_category(&tech, " Gadgets ", "treat").unwrap();
        assert_eq!(find(&v, "Gadgets"), tech);
        assert!(v.save_category(&tech, "gifts", "treat").is_err());
        assert!(v.save_category("", "Gadgets", "treat").is_err());
        assert!(v.save_category("nope", "New", "treat").is_err());
        assert!(v.save_category("", "New", "income").is_err());
        v.settings.chart_colours.push(ChartColour {
            key: format!("pie-{tech}"),
            colour: "#123456".into(),
        });
        for bad in ["", tech.as_str(), "nope", "cash"] {
            assert!(v.delete_category(&tech, bad).is_err());
        }
        let slot = |v: &Vault, id: &str| v.categories.iter().find(|c| c.id == id).unwrap().slot;
        assert_eq!((slot(&v, &tech), slot(&v, &gifts)), (Some(0), Some(7)));
        v.delete_category(&tech, &gifts).unwrap();
        assert_eq!(slot(&v, &gifts), Some(7));
        v.save_category("", "Garden", "treat").unwrap();
        assert_eq!(slot(&v, &find(&v, "Garden")), Some(0));
        assert_eq!(v.expenses[0].category_id, gifts);
        assert!(v.settings.chart_colours.is_empty());
        // Removed starting categories don't come back on the next open.
        v.upgrade();
        assert!(find(&v, "Tech").is_empty());

        // Investments: built-in ones can be renamed but not removed.
        v.save_category("crypto", "Coins", "asset").unwrap();
        assert_eq!(find(&v, "Coins"), "crypto");
        assert!(v.delete_category("crypto", "cash").is_err());
        assert!(v.save_category("", "Savings", "asset").is_err());
        v.save_category("", "Crypto", "asset").unwrap();
        v.save_category("", "Rainy day", "asset").unwrap();
        let rainy = find(&v, "Rainy day");
        let mut a = v.accounts[0].clone();
        a.category_id = gifts;
        assert!(v.upsert_account(a.clone()).is_err());
        a.category_id = rainy.clone();
        v.upsert_account(a).unwrap();
        assert!(v.delete_category(&rainy, "").is_err());
        v.delete_category(&rainy, "savings").unwrap();
        assert_eq!(v.accounts[0].category_id, "savings");
        // Cashflow headings are not touched from here.
        let housing = v.categories.iter().find(|c| c.name == "Housing").unwrap();
        let housing = housing.id.clone();
        assert!(v.delete_category(&housing, "").is_err());
    }

    fn pension(account_id: &str) -> Pension {
        Pension {
            born: "1985-05-20".into(),
            retire_age: 67,
            last_age: 90,
            salary: 4_500_000,
            tax_region: "uk".into(),
            state_weekly: 24_130,
            state_share: 10_000,
            other_income: 0,
            other_from_age: 67,
            target_income: 0,
            lump_first: true,
            inflation: 200,
            pay_growth: 300,
            later_growth: 300,
            pots: vec![PensionPot {
                name: " Work pension ".into(),
                provider: "Provider".into(),
                account_id: account_id.into(),
                value: 5_000_000,
                paid_by: "salary".into(),
                own: 500,
                employer: 300,
                funds: vec![PensionFund {
                    name: "Global fund".into(),
                    share: 10_000,
                    charge: 45,
                    growth: 500,
                    shares: 8_000,
                    bonds: 2_000,
                    property: 0,
                    cash: 0,
                }],
            }],
        }
    }

    fn mortgage(account_id: &str) -> Mortgage {
        Mortgage {
            name: "Home".into(),
            lender: "Lender".into(),
            account_id: account_id.into(),
            balance: 20_000_000,
            balance_date: "2026-12-01".into(),
            rate: 450,
            rate_until: "2028-12-01".into(),
            later_rate: 600,
            end_date: "2051-12-01".into(),
            kind: "repayment".into(),
            interest_only: 0,
            payment: 0,
            overpay_monthly: 0,
            overpay_once: 0,
            overpay_once_on: String::new(),
            overpay_allowance: 1_000,
            early_charge: 300,
            property_value: 30_000_000,
        }
    }

    #[test]
    fn calculator_details_are_checked_and_kept() {
        let (mut v, ids) = vault_with(&["Pot", "Loan"]);
        let (pot, loan) = (ids[0].clone(), ids[1].clone());
        v.save_pension(pension(&pot)).unwrap();
        v.save_mortgages(vec![mortgage(&loan)]).unwrap();
        assert_eq!(v.pension.as_ref().unwrap().pots[0].name, "Work pension");

        let bad: [fn(&mut Pension); 8] = [
            |p| p.state_share = 10_001,
            |p| p.born = "20/05/1985".into(),
            |p| p.last_age = p.retire_age,
            |p| p.salary = -1,
            |p| p.tax_region = "mars".into(),
            |p| p.pots[0].own = 10_001,
            |p| p.pots[0].account_id = "nope".into(),
            |p| p.pots[0].funds[0].growth = 9_000,
        ];
        for change in bad {
            let mut p = pension(&pot);
            change(&mut p);
            assert!(v.save_pension(p).is_err());
        }
        let bad: [fn(&mut Mortgage); 5] = [
            |m| m.name = " ".into(),
            |m| m.end_date.clear(),
            |m| m.kind = "other".into(),
            |m| m.rate = -1,
            |m| m.balance = -1,
        ];
        for change in bad {
            let mut m = mortgage(&loan);
            change(&mut m);
            assert!(v.save_mortgages(vec![m]).is_err());
        }

        let car = |name: &str| {
            let mut details = mortgage(&loan);
            details.name = name.into();
            Loan { apr: true, details }
        };
        v.save_loans(vec![car(" Car "), car("Sofa")]).unwrap();
        assert_eq!(v.loans[0].details.name, "Car");
        assert!(v.save_loans(vec![car("")]).is_err());

        // Pensions saved before the share existed count all of it.
        let mut old = serde_json::to_value(pension("")).unwrap();
        old.as_object_mut().unwrap().remove("state_share");
        let old: Pension = serde_json::from_value(old).unwrap();
        assert_eq!(old.state_share, 10_000);

        // They survive the file format, and lose only the link to an account.
        let json = serde_json::to_string(&v).unwrap();
        assert_eq!(serde_json::from_str::<Vault>(&json).unwrap(), v);
        v.delete_account(&pot).unwrap();
        v.delete_account(&loan).unwrap();
        let p = &v.pension.as_ref().unwrap().pots[0];
        assert!(p.account_id.is_empty() && p.value == 5_000_000);
        assert!(v.mortgages[0].account_id.is_empty());
        assert!(v.loans[0].details.account_id.is_empty());
    }

    #[test]
    fn chart_changes_are_checked_and_kept() {
        let (mut v, ids) = vault_with(&["A", "B"]);
        let placed = |id: &str| ChartBox {
            id: id.into(),
            at: Some([0, 10_000]),
            colour: "#12ab9F".into(),
            label: "below".into(),
            dx: -5,
            dy: 5,
        };
        let chart = |boxes| {
            let mut c = CashflowChart::default();
            c.boxes = boxes;
            c
        };
        // One for something that has gone is dropped.
        v.save_cashflow_chart(chart(vec![
            placed(&ids[0]),
            placed(&ids[1]),
            placed("gone"),
        ]))
        .unwrap();
        assert_eq!(v.cashflow_chart.boxes.len(), 2);
        let json = serde_json::to_string(&v).unwrap();
        assert_eq!(serde_json::from_str::<Vault>(&json).unwrap(), v);

        let bad: [fn(&mut CashflowChart); 8] = [
            |c| c.height = 100,
            |c| c.label_size = 40,
            |c| c.links = "other".into(),
            |c| c.boxes[0].at = Some([0, 10_001]),
            |c| c.boxes[0].colour = "red;x:y".into(),
            |c| c.boxes[0].label = "middle".into(),
            |c| c.boxes[0].dx = 9000,
            |c| c.boxes[1].id = c.boxes[0].id.clone(),
        ];
        for change in bad {
            let mut c = v.cashflow_chart.clone();
            change(&mut c);
            assert!(v.save_cashflow_chart(c).is_err());
        }
        assert_eq!(v.cashflow_chart.boxes.len(), 2);

        v.delete_account(&ids[0]).unwrap();
        assert_eq!(v.cashflow_chart.boxes[0].id, ids[1]);
    }

    /// Files from before some settings existed open with the defaults, and
    /// parts of the file that are no longer used are ignored.
    #[test]
    fn reads_older_files() {
        let json = r#"{"format_version":2,"created_at":1,"saved_at":2,
          "settings":{"auto_lock_minutes":9,"default_currency":"USD"},
          "accounts":[{"id":"a","name":"Main","kind":"checking","currency":"USD","opening_balance":0,"archived":false}],
          "categories":[],"transactions":[]}"#;
        let mut v: Vault = serde_json::from_str(json).unwrap();
        v.upgrade();
        assert_eq!(v.settings.check_in_every, "monthly");
        assert!(v.settings.setup_completed_on.is_empty());
        assert!(v.accounts[0].tracked);
        assert!(v.expenses.is_empty());
        assert_eq!(v.cashflow_chart, CashflowChart::default());
        assert!(!v.settings.pension_tab && !v.settings.mortgage_tab && !v.settings.loans_tab);
        assert!(v.settings.spending_tab);
        assert!(v.pension.is_none() && v.mortgages.is_empty() && v.loans.is_empty());
        assert!(v.accounts[0].category_id.is_empty());
        assert!(v.accounts[0].note.is_empty());
        assert_eq!(v.categories.len(), TREATS.len());
    }

    /// The UI works these out too, and is tested against the same file.
    #[test]
    fn settles_as_the_ui_does() {
        #[derive(Deserialize)]
        struct Case {
            entries: Vec<(String, i64, Option<i64>)>,
            paid_in: Option<Vec<i64>>,
        }
        let cases: Vec<Case> =
            serde_json::from_str(include_str!("../../tests/settle-cases.json")).unwrap();
        for case in cases {
            let (mut v, ids) = vault_with(&["A"]);
            v.accounts[0].track_returns = true;
            let list = case.entries.iter().map(|(date, paid_in, total)| {
                let mut e = entry(&ids[0], date, 1, *paid_in);
                e.invested_total = *total;
                e
            });
            let done = v.save_entries(list.collect(), &[]);
            let got: Vec<i64> = v.entries.iter().map(|e| e.paid_in).collect();
            assert_eq!(done.ok().map(|()| got), case.paid_in);
        }
    }
}
