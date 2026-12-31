<script>
  // A note that stays with an account from one check-in to the next.
  import { onDestroy, untrack } from "svelte";
  import { api, attempt } from "../api.js";

  let { account, onChange, onError } = $props();

  // What is being typed, or null while the note is only shown.
  let text = $state(null);
  let timer;
  const id = untrack(() => account.id);
  onDestroy(() => clearTimeout(timer));

  // Saved while typing, so that locking doesn't lose it.
  function type(e) {
    text = e.currentTarget.value;
    clearTimeout(timer);
    timer = setTimeout(commit, 600);
  }
  async function commit() {
    clearTimeout(timer);
    // The account shown can change just before this goes.
    if (text === null || account.id !== id || text.trim() === account.note) return true;
    return attempt(() => api.upsertAccount({ ...account, note: text }), onChange, onError);
  }
  async function done() {
    if (await commit()) text = null;
  }
  const focus = (el) => el.focus();
</script>

<div class="account-note">
  {#if text !== null}
    <textarea aria-label="Note about {account.name}" rows="2" maxlength="500" placeholder="Such as: lowest balance at the end of the month, before getting paid" value={text} oninput={type} onchange={commit} use:focus></textarea>
    <button type="button" class="link" onclick={done}>Done</button>
  {:else}
    {#if account.note}<span class="words">{account.note}</span>{/if}
    <button type="button" class="link" aria-label="{account.note ? 'Edit the' : 'Add a'} note about {account.name}" onclick={() => (text = account.note)}>{account.note ? "Edit note" : "Add a note"}</button>
  {/if}
</div>
