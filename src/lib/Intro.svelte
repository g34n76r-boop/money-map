<script>
  import { tick } from "svelte";
  import { api, errText } from "../api.js";
  import Brand from "./Brand.svelte";
  import Strength from "./Strength.svelte";
  import Symbol from "./Symbol.svelte";

  let { onCreated, onBack } = $props();

  let path = $state(null);
  let passphrase = $state("");
  let confirm = $state("");
  let strength = $state(null);
  let busy = $state(false);
  let error = $state("");
  let input = $state();

  async function choose() {
    error = "";
    try {
      const p = await api.pickNew();
      if (!p) return;
      path = p;
      await tick();
      input?.focus();
    } catch (e) {
      error = errText(e);
    }
  }

  let timer;
  function check() {
    clearTimeout(timer);
    timer = setTimeout(async () => (strength = passphrase ? await api.checkPassphrase(passphrase) : null), 200);
  }

  async function create(e) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    error = "";
    try {
      const v = await api.create(passphrase, confirm);
      passphrase = confirm = "";
      onCreated(v);
    } catch (err) {
      error = errText(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="page narrow">
  <section class="card">
    <h1 class="with-symbol"><Brand name="logo" /> Getting started</h1>
    <p class="lead">
      <strong>This isn't GPS navigation!</strong> Money map is the paper map equivalent of personal finance tracking.
    </p>
    <p>
      It shows where your money comes from, where it goes and how your savings and investments are growing.
      You draw the map once, then update it with a short check-in, usually once a month.
    </p>
    <ul class="features">
      <li><Symbol name="offline" size={26} /><div><strong>Offline</strong>The app never connects to the internet, your bank or any other service.</div></li>
      <li><Symbol name="lock" size={26} /><div><strong>Encrypted</strong>Everything is kept in one file that only opens with your passphrase. Copy that file to back it up.</div></li>
      <li><Symbol name="pencil" size={26} /><div><strong>Entered by hand</strong>You type in a few figures per account. There is nothing to import or link.</div></li>
    </ul>

    <h2>How it works</h2>
    <ol class="route">
      <li><strong>Cashflow.</strong> List your accounts, income and spending, and watch the diagram build.</li>
      <li><strong>Accounts.</strong> Say what each account is, and what to record for it.</li>
      <li><strong>Schedule.</strong> Add the dates that pay, bills and subscriptions move through your main accounts.</li>
      <li><strong>Spending.</strong> Choose whether to log the individual purchases that matter to you.</li>
      <li><strong>Check in.</strong> Enter each account's figures when the app says it's time. The dashboard does the rest.</li>
    </ol>
  </section>

  <form class="card" onsubmit={create} autocomplete="off">
    <h2>Create your file</h2>
    {#if !path}
      <p>First choose where to keep your encrypted file, such as your Documents folder.</p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="step-nav">
        <button type="button" onclick={onBack}>Back</button>
        <button type="button" class="primary" onclick={choose}>Choose where to save…</button>
      </div>
    {:else}
      <p class="path"><Symbol name="file" size={16} /> {path} <button type="button" class="link" onclick={choose}>Change</button></p>
      <label>Passphrase
        <input type="password" bind:this={input} bind:value={passphrase} oninput={check} required spellcheck="false" />
      </label>
      <Strength {strength} />
      <label>Repeat passphrase
        <input type="password" bind:value={confirm} required spellcheck="false" />
      </label>
      <p class="note">
        <strong>There is no way to recover your data without this passphrase.</strong> Write it down and keep it somewhere safe.
      </p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="step-nav">
        <button type="button" onclick={onBack} disabled={busy}>Back</button>
        <button class="primary" type="submit" disabled={busy || !confirm || !strength?.acceptable}>{busy ? "Encrypting…" : "Create and continue"}</button>
      </div>
    {/if}
  </form>
</div>
