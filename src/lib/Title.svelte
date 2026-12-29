<script>
  import { onMount, tick } from "svelte";
  import { api, errText } from "../api.js";
  import Brand from "./Brand.svelte";
  import Symbol from "./Symbol.svelte";

  let { onUnlocked, onGetStarted, notice = "" } = $props();

  let last = $state(null); // { path, name } of the file used last time
  let ready = $state(false);
  let chosen = $state(null); // the file being unlocked, or null for the menu
  let passphrase = $state("");
  let busy = $state(false);
  let error = $state("");
  let input = $state();

  async function refresh() {
    const s = await api.status();
    last = s.selected_path ? { path: s.selected_path, name: s.selected_name } : null;
    ready = true;
  }
  onMount(refresh);

  async function ask(file) {
    chosen = file;
    error = "";
    await tick();
    input?.focus();
  }

  async function loadFile() {
    error = "";
    try {
      if (await api.pickExisting()) {
        await refresh();
        if (last) ask(last);
      }
    } catch (e) {
      error = errText(e);
    }
  }

  async function unlock(e) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    error = "";
    try {
      const v = await api.unlock(passphrase);
      passphrase = "";
      onUnlocked(v, chosen);
    } catch (err) {
      error = errText(err);
      await tick();
      input?.select();
    } finally {
      busy = false;
    }
  }

  function back() {
    chosen = null;
    passphrase = error = "";
  }
</script>

<div class="title-page">
  <section class="cover">
    <Brand name="logo" />
    <h1>money map</h1>
    <p class="tagline">Offline, encrypted and yours</p>
    <div class="cover-body">
      {#if notice}<p class="note" role="status">{notice}</p>{/if}
      {#if chosen}
        <form onsubmit={unlock} autocomplete="off">
          <p class="path" title={chosen.path}><Symbol name="file" size={16} /> {chosen.name}</p>
          <label>
            Passphrase
            <input type="password" bind:this={input} bind:value={passphrase} required spellcheck="false" />
          </label>
          {#if error}<p class="error" role="alert">{error}</p>{/if}
          <button class="primary wide" type="submit" disabled={busy || !passphrase}>{busy ? "Unlocking…" : "Unlock"}</button>
          <button class="link wide" type="button" onclick={back} disabled={busy}>Back</button>
        </form>
      {:else if ready}
        <div class="signposts">
          <button class="signpost" class:primary={last} disabled={!last} onclick={() => ask(last)}>
            <span><Symbol name="history" size={28} /><span class="words">Continue Session<small>{last ? last.name : "No file opened on this computer yet"}</small></span></span>
          </button>
          <button class="signpost" onclick={loadFile}>
            <span><Symbol name="map" size={28} /><span class="words">Load from file<small>Open a money map file or restore a backup</small></span></span>
          </button>
          <button class="signpost" class:primary={!last} onclick={onGetStarted}>
            <span><Symbol name="signpost" size={28} /><span class="words">Get Started<small>Set up a new money map</small></span></span>
          </button>
        </div>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
      {/if}
    </div>
    <p class="cover-foot"><Symbol name="lock" size={14} /> Nothing you enter leaves this computer.</p>
  </section>
</div>
