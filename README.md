<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/banner-dark.svg">
    <img src="public/banner-light.svg" alt="money map">
  </picture>
</h1>

An offline personal finance tracker for Linux, Windows and macOS. Everything
you enter is kept in **one encrypted file** that you can back up, archive and
restore by copying it. Nothing is ever sent over the network.

![Dashboard](docs/dashboard.png)

## What it does

**Getting Started** sets the app up in four steps:

1. **Cashflow.** List accounts, income and spending, and a Sankey diagram builds
   as you type. Choose which accounts to track and how often to enter data
   (monthly is recommended).
2. **Accounts.** Give each account a type (cash, savings, equities, metals,
   crypto, ...) and choose what to record: a balance, or money invested and value.
3. **Schedule.** Add the dates money arrives in and leaves the main accounts,
   including monthly and annual subscriptions.
4. **Spending.** Choose whether you want the Spending tab, beside example
   expenses and the chart they give.

**To add older figures**, open Data entry and choose Fill in past months: a table
for each account with a row a month. Money invested is given as a total or as the
amount since the entry before, and adding older entries never counts it twice.

**Once set up**, the app has these tabs, listed down the left:

- **Dashboard**: what you own by type over time, as stacked areas or columns,
  plus net worth, the return on each investment, and non-essential spending by
  category (pie) and by month against your target (line)
- **Cashflow**: the Sankey diagram of your monthly plan. **Adjust chart** lets you
  drag its boxes and labels, which snap into line (hold Alt to move freely, or use
  the arrow keys), and change colours, labels and height. An account whose
  money in and out don't match is marked in amber with its shortfall or remainder,
  unless it only receives
- **Schedule**: one month of payments by day, and what subscriptions cost a year
- **Spending**: record non-essential purchases one at a time, with a date and a
  category, and set a monthly target. This is separate from the cashflow plan
  and does not change account balances. It is optional: Getting Started asks
  whether you want it, and Settings can turn it on or off. Off hides the tab, its
  dashboard charts and its categories, and keeps anything already recorded. Files
  made before it was optional open with it on

Three more tabs are off to begin with. Getting Started offers them if your
cashflow mentions a pension, a mortgage or another loan, and Settings can turn
them on or off:

- **Pension**: enter your pots, contributions, funds, charges and what the funds
  hold, and see what they could pay with the State Pension (all, part or none of it), after tax and in
  today's money. The UK rules are for 2026/27 and live in `src/lib/uk.js`; the
  app is offline, so they need updating there each tax year
- **Mortgage**: enter your loan and see the payments now and after the rate
  changes, the interest left, and what overpaying would save

- **Loans**: the same for all your other loans, such as car finance (including a
  balloon payment) and personal loans, with their totals

All are estimates, not financial advice. A pot or loan can take its value from
the latest entry of one of your accounts.

**Data entry** covers one account at a time, with your accounts listed down the left.
The line under each page's title says how long until the next entry, and the
Enter data button in the top right turns amber when one is overdue. For investments you enter money invested (this month, or
the total so far), anything withdrawn, and the value now:

    return = value now + withdrawn - invested
    %      = return / invested

Each account can have a **note**, such as how you work out its figure ("lowest
balance at the end of the month, before getting paid"). It stays with the account
and shows each time you enter data. Add one there, in Getting Started or in Settings.

Also:

- Auto-save a few seconds after each change, `Ctrl+S` to save now, `Ctrl+L` to lock
- Auto-lock after a configurable idle time (default 5 minutes)
- Encrypted backups to any location; the last three versions are also kept beside the file.
  Opening a backup makes a new file to work in and leaves the backup as it was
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
  **Restore** = "Load from file" on the title page, and choose the copy.

Files made by the first prototype (format 1) still open. Their transactions are
kept in the file, but no screen shows them any more; balances carry over until
the first data entry. Once saved, the file is format 2, which the first
prototype refuses to open.

There is no way to recover the data without the passphrase. A printable
recovery key and an optional key file / YubiKey second factor are planned.

See [SECURITY.md](SECURITY.md) for the security design and its limits.

## Install

Installers are on the [releases page](https://github.com/g34n76r-boop/money-map/releases)
once a version is published. [docs/INSTALL.md](docs/INSTALL.md) says which file to
pick and how to get past the first-time warnings on Windows and Mac.

To make a new version, raise `version` in `src-tauri/tauri.conf.json` and merge it
to main. GitHub builds the installers and puts them in a draft release, which you
publish when you are happy with it.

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
npm test                     # sums, dates and the Sankey layout
cd src-tauri && cargo test   # data rules, encryption and saving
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
| `src/lib/rules.json` | Account types and investment categories, read by both sides |
| `src/lib/finance.js`, `src/lib/sankey.js` | Returns, check-in dates, chart data and layout |
| `src/lib/arrange.js` | Orders the cashflow diagram so that its bands don't cross |
| `src/lib/snap.js` | Lining up boxes as they are moved in the cashflow diagram |
| `tools/make-topo.mjs` | Draws the contour background (`npm run topo`) |

## Look

The logo and banner each have a light and a dark version in `public/`, and the
app shows the one that matches its mode. It follows the computer's light or dark
setting until you use the switch on the title page or in the top bar, or choose
one in Settings. The app icon is one design for both:
`npx tauri icon docs/app-icon.svg` rebuilds it.

Investment and spending categories can be renamed, added and removed in Settings;
removing one that is in use moves its accounts or expenses to another.

Click a coloured box in any chart's key to change that colour while you look at
the chart. `src/lib/colours.js` holds the starting colours, and the choices are
kept in the encrypted file.

The style follows macOS: a sidebar, a toolbar and grouped boxes, with black and
white buttons. `src/mac.css` holds it, on top of the basics in `src/app.css`.
Each tab has its own picture at the bottom of the sidebar, in `src/lib/scenes.js`.

All the artwork is original. The contours on the title page are an invented
landscape drawn by a script, so no Ordnance Survey artwork or map data is used.
On a Mac the text is in the system typeface. Elsewhere it is Inter (SIL Open Font
License, in `public/inter-license.txt`), bundled so the app stays offline.
