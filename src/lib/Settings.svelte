<script>
  import { api, when, errText } from "../api.js";
  import AccountTypes from "./AccountTypes.svelte";
  import Categories from "./Categories.svelte";
  import ChartColours from "./ChartColours.svelte";
  import CheckInPlan from "./CheckInPlan.svelte";
  import Strength from "./Strength.svelte";
  import { theme, setTheme } from "./theme.svelte.js";

  let { view, onChange, onError, onNotice } = $props();

  // Local copies to edit; saved back with "Save preferences".
  // svelte-ignore state_referenced_locally
  let minutes = $state(view.data.settings.auto_lock_minutes);
  // svelte-ignore state_referenced_locally
  let currency = $state(view.data.settings.default_currency);
  let current = $state("");
  let next = $state("");
  let confirm = $state("");
  let strength = $state(null);
  let busy = $state(false);

  async function saveSettings(e) {
    e.preventDefault();
    try {
      onChange(await api.updateSettings({ ...view.data.settings, auto_lock_minutes: Number(minutes), default_currency: currency }));
      onNotice("Settings updated.");
    } catch (err) {
      onError(errText(err));
    }
  }

  async function setTab(key, on) {
    try {
      onChange(await api.updateSettings({ ...view.data.settings, [key]: on }));
    } catch (err) {
      onError(errText(err));
    }
  }

  let t;
  function check() {
    clearTimeout(t);
    t = setTimeout(async () => (strength = next ? await api.checkPassphrase(next) : null), 200);
  }

  async function changePass(e) {
    e.preventDefault();
    busy = true;
    try {
      await api.changePassphrase(current, next, confirm);
      current = next = confirm = "";
      strength = null;
      onNotice("Passphrase changed and your file was saved with it. Older backups still open with the old passphrase.");
    } catch (err) {
      onError(errText(err));
    } finally {
      busy = false;
    }
  }
</script>

<h1>Settings</h1>
<section class="card" id="accounts">
  <h3>Accounts</h3>
  <AccountTypes {view} {onChange} {onError} manage />
</section>
<div id="categories"><Categories {view} {onChange} {onError} /></div>
<section class="card">
  <h3>Data entry</h3>
  <CheckInPlan {view} {onChange} {onError} />
</section>
<section class="card">
  <h3>Calculator tabs</h3>
  <p class="chips">
    {#each [["pension_tab", "Pension calculator"], ["mortgage_tab", "Mortgage calculator"]] as [key, label] (key)}
      <label class="check"><input type="checkbox" checked={view.data.settings[key]} onchange={(e) => setTab(key, e.currentTarget.checked)} /> {label}</label>
    {/each}
  </p>
  <p class="muted small">Turning a tab off hides it. What you filled in is kept for when you turn it on again.</p>
</section>
<section class="card">
  <h3>Appearance</h3>
  <label class="inline">Light or dark mode
    <select value={theme.choice ?? ""} onchange={(e) => setTheme(e.currentTarget.value || null)}>
      <option value="">Same as this computer</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  </label>
</section>
<section class="card"><ChartColours {view} {onChange} {onError} /></section>
<section class="settings">
  <form class="card" onsubmit={saveSettings}>
    <h3>Preferences</h3>
    <label>Lock after this many idle minutes
      <input type="number" min="1" max="120" bind:value={minutes} required />
    </label>
    <label>Currency (changes the symbol, does not convert amounts)
      <input maxlength="3" bind:value={currency} required />
    </label>
    <button class="primary" type="submit">Save preferences</button>
  </form>

  <form class="card" onsubmit={changePass} autocomplete="off">
    <h3>Change passphrase</h3>
    <label>Current passphrase <input type="password" bind:value={current} required /></label>
    <label>New passphrase <input type="password" bind:value={next} oninput={check} required /></label>
    <Strength {strength} />
    <label>Repeat new passphrase <input type="password" bind:value={confirm} required /></label>
    <button class="primary" type="submit" disabled={busy || !strength?.acceptable}>{busy ? "Working…" : "Change passphrase"}</button>
  </form>

  <div class="card">
    <h3>This file</h3>
    <p><span class="muted">File</span><br /><code>{view.path}</code></p>
    <p><span class="muted">Created</span> {when(view.data.created_at)}</p>
    <p><span class="muted">Last saved</span> {when(view.data.saved_at)}</p>
    <p class="muted small">
      This is a standard <code>age</code> file. Backups are plain copies and stay encrypted.
      To restore, open a backup copy with "Load from file". The three previous versions are kept beside the file as
      <code>.bak1</code> to <code>.bak3</code>. You can also decrypt the file without this app:
      <code>age -d {view.file_name}</code>.
    </p>
  </div>
</section>
