<script>
  import { api, errText } from "../api.js";
  import { assetCategories, categoryOf, KINDS, isDebt } from "./finance.js";
  import Symbol from "./Symbol.svelte";

  // `manage` adds archiving and deleting, for the settings page.
  let { view, onChange, onError, manage = false } = $props();
  let showArchived = $state(false);
  const shown = $derived(view.data.accounts.filter((a) => (manage ? showArchived || !a.archived : a.tracked && !a.archived)));

  async function save(a, changes) {
    try {
      onChange(await api.upsertAccount({ ...a, ...changes }));
    } catch (e) {
      onError(errText(e));
      onChange(await api.get()); // put the field back
    }
  }
  async function remove(a) {
    try {
      onChange(await api.deleteAccount(a.id));
    } catch (e) {
      onError(errText(e));
    }
  }
  const setKind = (a, kind) => save(a, { kind, track_returns: !!KINDS[kind].returns, main: !!KINDS[kind].main });
</script>

<div class="scroll">
  <table class="types">
    <thead><tr><th>Account</th><th>Type</th>{#if manage}<th>Category</th>{/if}<th>At each check-in, record</th><th>Main account</th>{#if manage}<th>Tracked</th><th></th>{/if}</tr></thead>
    <tbody>
      {#each shown as a (a.id)}
        <tr class:archived={a.archived}>
          <td><span class="with-symbol"><Symbol name={a.kind} />
            <input aria-label="Account name" value={a.name} maxlength="80" onchange={(e) => save(a, { name: e.currentTarget.value })} /></span></td>
          <td>
            <select aria-label="Type of {a.name}" value={a.kind} onchange={(e) => setKind(a, e.currentTarget.value)}>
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
      {:else}
        <tr><td colspan="7" class="muted">No tracked accounts yet. Go back a step to add some.</td></tr>
      {/each}
    </tbody>
  </table>
</div>
{#if manage && view.data.accounts.some((a) => a.archived)}
  <label class="check"><input type="checkbox" bind:checked={showArchived} /> Show archived accounts</label>
{/if}
