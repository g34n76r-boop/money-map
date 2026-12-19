<script>
  import { onMount } from "svelte";
  import { api, when, errText } from "./api.js";
  import Unlock from "./lib/Unlock.svelte";
  import Accounts from "./lib/Accounts.svelte";
  import Transactions from "./lib/Transactions.svelte";
  import Categories from "./lib/Categories.svelte";
  import Settings from "./lib/Settings.svelte";

  let view = $state(null); // VaultView from the backend, or null when locked
  let tab = $state("transactions");
  let notice = $state("");
  let error = $state("");
  let saving = $state(false);
  let saveTimer;

  const AUTOSAVE_MS = 4000;

  function unlocked(v) {
    view = v;
    tab = v.data.accounts.length ? "transactions" : "accounts";
    notice = v.saved_at_on_unlock
      ? `Unlocked ${v.file_name}. Last saved ${when(v.saved_at_on_unlock)}.`
      : `Created ${v.file_name}.`;
    error = "";
  }

  // Every change comes back as the new view; save a few seconds later.
  function changed(v) {
    view = v;
    error = "";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, AUTOSAVE_MS);
  }

  async function save() {
    clearTimeout(saveTimer);
    if (!view?.dirty) return;
    saving = true;
    try {
      await api.save();
      view = await api.get();
    } catch (e) {
      error = `Save failed: ${errText(e)}`;
    } finally {
      saving = false;
    }
  }

  async function lock() {
    clearTimeout(saveTimer);
    try {
      await api.lock();
      wipe("Locked.");
    } catch (e) {
      error = `Could not save before locking: ${errText(e)}`;
    }
  }

  function wipe(msg) {
    view = null;
    notice = msg;
    error = "";
  }

  async function backup() {
    try {
      const dest = await api.backup();
      if (dest) notice = `Encrypted backup saved to ${dest}`;
      view = await api.get();
    } catch (e) {
      error = errText(e);
    }
  }

  onMount(() => {
    // Tell the backend about activity at most every 20 s, to postpone auto-lock.
    let last = 0;
    const activity = () => {
      if (!view) return;
      const now = Date.now();
      if (now - last > 20000) {
        last = now;
        api.heartbeat().then((stillOpen) => {
          if (!stillOpen && view) wipe("Locked after inactivity.");
        });
      }
    };
    const events = ["keydown", "pointerdown", "wheel"];
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));

    const keys = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s" && view) {
        e.preventDefault();
        save();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "l" && view) {
        e.preventDefault();
        lock();
      }
    };
    window.addEventListener("keydown", keys);

    const unsubs = [
      api.onLocked(() => wipe("Locked after inactivity.")),
      api.onSaveFailed((msg) => (error = `Save failed: ${msg}`)),
    ];
    return () => {
      events.forEach((e) => window.removeEventListener(e, activity));
      window.removeEventListener("keydown", keys);
      unsubs.forEach((p) => p.then((f) => f()));
    };
  });
</script>

{#if !view}
  <Unlock onUnlocked={unlocked} {notice} />
{:else}
  <div class="shell">
    <header>
      <div class="brand">
        <strong>money-map</strong>
        <span class="file" title={view.path}>{view.file_name}</span>
      </div>
      <nav>
        {#each [["transactions", "Transactions"], ["accounts", "Accounts"], ["categories", "Categories"], ["settings", "Settings"]] as [id, label]}
          <button class:active={tab === id} onclick={() => (tab = id)}>{label}</button>
        {/each}
      </nav>
      <div class="actions">
        <span class="savestate">
          {#if saving}Saving…{:else if view.dirty}Unsaved changes{:else}Saved {when(view.data.saved_at)}{/if}
        </span>
        <button onclick={save} disabled={!view.dirty || saving} title="Ctrl+S">Save</button>
        <button onclick={backup}>Backup…</button>
        <button class="primary" onclick={lock} title="Ctrl+L">Lock</button>
      </div>
    </header>

    {#if error}<div class="banner error" role="alert">{error}</div>{/if}
    {#if notice}
      <div class="banner">
        {notice}
        <button class="link" onclick={() => (notice = "")}>Dismiss</button>
      </div>
    {/if}

    <main>
      {#if tab === "transactions"}
        <Transactions {view} onChange={changed} onError={(e) => (error = e)} />
      {:else if tab === "accounts"}
        <Accounts {view} onChange={changed} onError={(e) => (error = e)} />
      {:else if tab === "categories"}
        <Categories {view} onChange={changed} onError={(e) => (error = e)} />
      {:else}
        <Settings {view} onChange={changed} onError={(e) => (error = e)} onNotice={(n) => (notice = n)} />
      {/if}
    </main>
  </div>
{/if}
