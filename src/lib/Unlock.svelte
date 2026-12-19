<script>
  import { onMount, tick } from "svelte";
  import { api, errText } from "../api.js";
  import Strength from "./Strength.svelte";

  let { onUnlocked, notice = "" } = $props();

  let mode = $state("open"); // "open" or "create"
  let path = $state(null);
  let passphrase = $state("");
  let confirm = $state("");
  let busy = $state(false);
  let error = $state("");
  let strength = $state(null);
  let passInput = $state();

  async function focusPass() {
    await tick();
    passInput?.focus();
  }

  onMount(async () => {
    const s = await api.status();
    path = s.selected_path;
    if (!path) mode = "create";
  });

  async function chooseExisting() {
    error = "";
    try {
      const p = await api.pickExisting();
      if (p) {
        path = p;
        mode = "open";
        focusPass();
      }
    } catch (e) {
      error = errText(e);
    }
  }

  async function chooseNew() {
    error = "";
    try {
      const p = await api.pickNew();
      if (p) {
        path = p;
        mode = "create";
        passphrase = confirm = "";
        strength = null;
        focusPass();
      }
    } catch (e) {
      error = errText(e);
    }
  }

  let checkTimer;
  function onPassInput() {
    if (mode !== "create") return;
    clearTimeout(checkTimer);
    checkTimer = setTimeout(async () => {
      strength = passphrase ? await api.checkPassphrase(passphrase) : null;
    }, 200);
  }

  async function submit(e) {
    e.preventDefault();
    if (!path || busy) return;
    busy = true;
    error = "";
    try {
      const v = mode === "create" ? await api.create(passphrase, confirm) : await api.unlock(passphrase);
      passphrase = confirm = "";
      onUnlocked(v);
    } catch (err) {
      error = errText(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="unlock">
  <form class="card" onsubmit={submit} autocomplete="off">
    <h1>money-map</h1>
    <p class="muted">Your finances, in one encrypted file that never leaves this computer.</p>

    {#if notice}<p class="banner">{notice}</p>{/if}

    <div class="segmented">
      <button type="button" class:active={mode === "open"} onclick={chooseExisting}>Open a vault…</button>
      <button type="button" class:active={mode === "create"} onclick={chooseNew}>New vault…</button>
    </div>

    {#if path}
      <p class="path" title={path}>{mode === "create" ? "New file: " : "File: "}<code>{path}</code></p>

      <label>
        Passphrase
        <!-- svelte-ignore a11y_autofocus -->
        <input type="password" bind:this={passInput} bind:value={passphrase} oninput={onPassInput} required autofocus spellcheck="false" />
      </label>

      {#if mode === "create"}
        <Strength {strength} />
        <label>
          Repeat passphrase
          <input type="password" bind:value={confirm} required spellcheck="false" />
        </label>
        <p class="warn">
          There is no way to recover your data without this passphrase. Write it down and keep it somewhere safe.
        </p>
      {/if}

      {#if error}<p class="error" role="alert">{error}</p>{/if}

      <button class="primary wide" type="submit" disabled={busy || !passphrase || (mode === "create" && !strength?.acceptable)}>
        {#if busy}{mode === "create" ? "Encrypting…" : "Unlocking…"}{:else if mode === "create"}Create vault{:else}Unlock{/if}
      </button>
    {:else}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <p class="muted">Open an existing vault file, or create a new one to get started.</p>
    {/if}
  </form>
</div>
