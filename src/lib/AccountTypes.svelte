<script>
  import { api, attempt, plural } from "../api.js";
  import { assetCategories, categoryOf, entriesFor, KINDS, isDebt } from "./finance.js";
  import AccountNote from "./AccountNote.svelte";
  import Symbol from "./Symbol.svelte";

  // `manage` adds archiving and deleting, for the settings page.
  let { view, onChange, onError, manage = false } = $props();
  let showArchived = $state(false);
  const shown = $derived(view.data.accounts.filter((a) => (manage ? showArchived || !a.archived : a.tracked && !a.archived)));

  // `field` is a text input to put back when its new value is refused.
  async function save(a, changes, field) {
    if (!(await attempt(() => api.upsertAccount({ ...a, ...changes }), onChange, onError)) && field) field.value = a.name;
  }
  const remove = (a) => attempt(() => api.deleteAccount(a.id), onChange, onError);
  const applyKind = (a, kind) => save(a, { kind, track_returns: !!KINDS[kind].returns, main: !!KINDS[kind].main });

  // Money owed is kept as negative values, so changing to or from a debt can
  // turn what is recorded round. Ask first: { id, kind, count }.
  let turning = $state(null);
  function setKind(a, select) {
    const kind = select.value, debt = isDebt({ kind });
    const entries = entriesFor(view.data, a.id);
    const latest = entries.at(-1)?.value ?? 0;
    turning = null;
    if (debt === isDebt(a) || (debt ? latest <= 0 : latest >= 0)) return applyKind(a, kind);
    select.value = a.kind;
    turning = { id: a.id, kind, count: entries.length };
  }
</script>

<div class="scroll">
  <table class="types">
    <thead><tr><th>Account</th><th>Type</th>{#if manage}<th>Category</th>{/if}<th>At each check-in, record</th><th>Main account</th>{#if manage}<th>Tracked</th><th></th>{/if}</tr></thead>
    <tbody>
      {#each shown as a (a.id)}
        <tr class="has-note" class:archived={a.archived}>
          <td><span class="with-symbol"><Symbol name={a.kind} />
            <input aria-label="Account name" value={a.name} maxlength="80" onchange={(e) => save(a, { name: e.currentTarget.value }, e.currentTarget)} /></span></td>
          <td>
            <select aria-label="Type of {a.name}" value={a.kind} onchange={(e) => setKind(a, e.currentTarget)}>
              {#each Object.entries(KINDS) as [k, info]}<option value={k}>{info.label}</option>{/each}
            </select>
          </td>
          {#if manage}
            <td>
              {#if isDebt(a)}
                <span class="muted">Not in the chart</span>
              {:else}
                <select aria-label="Category of {a.name}" value={categoryOf(view.data, a)} onchange={(e) => save(a, { category_id: e.currentTarget.value === KINDS[a.kind].group ? "" : e.currentTarget.value })}>
                  {#each assetCategories(view.data) as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
                </select>
              {/if}
            </td>
          {/if}
          <td>
            {#if isDebt(a)}
              Amount owed
            {:else}
              <select aria-label="What to record for {a.name}" value={a.track_returns ? "returns" : "value"} onchange={(e) => save(a, { track_returns: e.currentTarget.value === "returns" })}>
                <option value="value">Balance only</option>
                <option value="returns">Money invested and value</option>
              </select>
            {/if}
          </td>
          <td><label class="check"><input type="checkbox" checked={a.main} onchange={(e) => save(a, { main: e.currentTarget.checked })} /> Schedule</label></td>
          {#if manage}
            <td><label class="check"><input type="checkbox" checked={a.tracked} onchange={(e) => save(a, { tracked: e.currentTarget.checked })} /> Track</label></td>
            <td class="row-actions">
              <button class="link" onclick={() => save(a, { archived: !a.archived })}>{a.archived ? "Restore" : "Archive"}</button>
              <button class="link danger" onclick={() => remove(a)}>Delete</button>
            </td>
          {/if}
        </tr>
        <tr class="note-row" class:archived={a.archived}><td colspan="7"><AccountNote account={a} {onChange} {onError} /></td></tr>
        {#if turning?.id === a.id}
          <tr><td colspan="7">
            <div class="row-form" role="alert">
              <span>{turning.count === 1 ? "Its recorded figure" : `Its ${plural(turning.count, "recorded figure")}`} will count as money you {isDebt(turning) ? "owe" : "have"} instead of money you {isDebt(turning) ? "have" : "owe"}.</span>
              <button class="primary" onclick={() => (applyKind(a, turning.kind), (turning = null))}>Change to {KINDS[turning.kind].label}</button>
              <button class="link" onclick={() => (turning = null)}>Cancel</button>
            </div>
          </td></tr>
        {/if}
      {:else}
        <tr><td colspan="7" class="muted">No tracked accounts yet. Go back a step to add some.</td></tr>
      {/each}
    </tbody>
  </table>
</div>
{#if manage && view.data.accounts.some((a) => a.archived)}
  <label class="check"><input type="checkbox" bind:checked={showArchived} /> Show archived accounts</label>
{/if}
