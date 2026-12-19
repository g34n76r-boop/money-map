<script>
  import { api, money, centsToInput, errText } from "../api.js";

  let { view, onChange, onError } = $props();

  const KINDS = ["checking", "savings", "credit", "cash", "investment", "loan", "other"];
  const blank = () => ({
    id: "",
    name: "",
    kind: "checking",
    currency: view.data.settings.default_currency,
    opening_balance: "",
    archived: false,
  });
  let form = $state(blank());
  let showArchived = $state(false);

  let balances = $derived.by(() => {
    const b = {};
    for (const a of view.data.accounts) b[a.id] = a.opening_balance;
    for (const t of view.data.transactions) b[t.account_id] = (b[t.account_id] ?? 0) + t.amount;
    return b;
  });

  let totals = $derived.by(() => {
    const byCur = {};
    for (const a of view.data.accounts) {
      if (a.archived) continue;
      byCur[a.currency] = (byCur[a.currency] ?? 0) + balances[a.id];
    }
    return Object.entries(byCur);
  });

  let shown = $derived(view.data.accounts.filter((a) => showArchived || !a.archived));

  function edit(a) {
    form = { ...a, opening_balance: centsToInput(a.opening_balance) };
  }

  async function submit(e) {
    e.preventDefault();
    try {
      onChange(await api.upsertAccount({ ...form }));
      form = blank();
    } catch (err) {
      onError(errText(err));
    }
  }

  async function toggleArchive(a) {
    try {
      onChange(await api.upsertAccount({ ...a, opening_balance: centsToInput(a.opening_balance), archived: !a.archived }));
    } catch (err) {
      onError(errText(err));
    }
  }

  async function remove(a) {
    try {
      onChange(await api.deleteAccount(a.id));
    } catch (err) {
      onError(errText(err));
    }
  }
</script>

<section>
  <div class="totals">
    {#each totals as [cur, cents]}
      <div class="total"><span class="muted">Net worth ({cur})</span><strong class:neg={cents < 0}>{money(cents, cur)}</strong></div>
    {/each}
  </div>

  <form class="row-form" onsubmit={submit}>
    <input placeholder="Account name" bind:value={form.name} required maxlength="80" />
    <select bind:value={form.kind}>
      {#each KINDS as k}<option value={k}>{k}</option>{/each}
    </select>
    <input class="short" placeholder="USD" bind:value={form.currency} maxlength="3" required />
    <input class="amount" placeholder="Opening balance" bind:value={form.opening_balance} inputmode="decimal" />
    <button class="primary" type="submit">{form.id ? "Update" : "Add account"}</button>
    {#if form.id}<button type="button" onclick={() => (form = blank())}>Cancel</button>{/if}
  </form>

  <label class="check"><input type="checkbox" bind:checked={showArchived} /> Show archived</label>

  <table>
    <thead><tr><th>Name</th><th>Type</th><th class="num">Balance</th><th></th></tr></thead>
    <tbody>
      {#each shown as a (a.id)}
        <tr class:archived={a.archived}>
          <td>{a.name}</td>
          <td>{a.kind}</td>
          <td class="num" class:neg={balances[a.id] < 0}>{money(balances[a.id], a.currency)}</td>
          <td class="row-actions">
            <button class="link" onclick={() => edit(a)}>Edit</button>
            <button class="link" onclick={() => toggleArchive(a)}>{a.archived ? "Unarchive" : "Archive"}</button>
            <button class="link danger" onclick={() => remove(a)}>Delete</button>
          </td>
        </tr>
      {:else}
        <tr><td colspan="4" class="muted">No accounts yet. Add your first one above.</td></tr>
      {/each}
    </tbody>
  </table>
</section>
