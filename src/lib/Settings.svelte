<script>
  import { api, when, errText } from "../api.js";
  import Strength from "./Strength.svelte";

  let { view, onChange, onError, onNotice } = $props();

  // A local copy to edit; saved back with "Save preferences".
  // svelte-ignore state_referenced_locally
  let settings = $state({ ...view.data.settings });
  let current = $state("");
  let next = $state("");
  let confirm = $state("");
  let strength = $state(null);
  let busy = $state(false);

  async function saveSettings(e) {
    e.preventDefault();
    try {
      onChange(await api.updateSettings({ ...settings, auto_lock_minutes: Number(settings.auto_lock_minutes) }));
      onNotice("Settings updated.");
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
      onNotice("Passphrase changed and the vault was saved with it. Older backups still open with the old passphrase.");
    } catch (err) {
      onError(errText(err));
    } finally {
      busy = false;
    }
  }
</script>

<section class="settings">
  <form class="card" onsubmit={saveSettings}>
    <h3>Preferences</h3>
    <label>Lock after this many idle minutes
      <input type="number" min="1" max="120" bind:value={settings.auto_lock_minutes} required />
    </label>
    <label>Default currency
      <input maxlength="3" bind:value={settings.default_currency} required />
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
    <h3>This vault</h3>
    <p><span class="muted">File</span><br /><code>{view.path}</code></p>
    <p><span class="muted">Created</span> {when(view.data.created_at)}</p>
    <p><span class="muted">Last saved</span> {when(view.data.saved_at)}</p>
    <p class="muted small">
      The vault is a standard <code>age</code> file. Backups are plain copies and stay encrypted.
      To restore, open a backup copy with "Open a vault…". The three previous versions are kept beside the file as
      <code>.bak1</code> to <code>.bak3</code>. You can also decrypt the file without this app:
      <code>age -d {view.file_name}</code>.
    </p>
  </div>
</section>
