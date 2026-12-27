<script>
  // Records non-essential purchases one at a time.
  import { api, money, centsToInput, errText, niceDate, today } from "../api.js";
  import { parseAmount } from "./finance.js";
  import TargetNote from "./TargetNote.svelte";

  let { view, onChange, onError, onManage } = $props();

  const PAGE = 50;
  const now = today();
  const data = $derived(view.data);
  const cur = $derived(data.settings.default_currency);
  const mine = $derived(data.categories.filter((c) => c.kind === "treat"));
  const names = $derived(mine.map((c) => c.name));
  const nameOf = (id) => mine.find((c) => c.id === id)?.name ?? "";

  const blank = (date = now) => ({ id: "", date, item: "", category: "", amount: "" });
  let form = $state(blank());
  let itemInput = $state();
  let filter = $state("");
  let limit = $state(PAGE);
  const used = $derived(mine.filter((c) => data.expenses.some((x) => x.category_id === c.id)));
  const wanted = $derived(used.some((c) => c.id === filter) ? filter : "");
  const list = $derived(data.expenses.filter((x) => !wanted || x.category_id === wanted).toReversed());

  async function submit(e) {
    e.preventDefault();
    try {
      onChange(await api.upsertExpense({ ...form }));
      // Keep the date: several things are often entered for the same day.
      form = blank(form.id ? now : form.date);
      itemInput?.focus();
    } catch (err) {
      onError(errText(err));
    }
  }
  function edit(x) {
    form = { id: x.id, date: x.date, item: x.item, category: nameOf(x.category_id), amount: centsToInput(x.amount) };
    itemInput?.focus();
  }
  async function remove(x) {
    try {
      onChange(await api.deleteExpense(x.id));
      if (form.id === x.id) form = blank();
    } catch (err) {
      onError(errText(err));
    }
  }
  async function setTarget(e) {
    const input = e.currentTarget;
    const v = input.value.trim() === "" ? 0 : parseAmount(input.value);
    if (v === null || v < 0) {
      onError("Enter the target as an amount such as 200, or leave it empty for no target");
      input.value = data.settings.spending_target ? centsToInput(data.settings.spending_target) : "";
      return;
    }
    try {
      onChange(await api.updateSettings({ ...data.settings, spending_target: v }));
    } catch (err) {
      onError(errText(err));
    }
  }
</script>

<h1>Non-essential spending</h1>

<section class="card">
  <div class="row-form">
    <label class="inline">Monthly target: less than
      <input class="amount" inputmode="decimal" placeholder="no target" value={data.settings.spending_target ? centsToInput(data.settings.spending_target) : ""} onchange={setTarget} />
    </label>
    <span><TargetNote {data} today={now} /></span>
  </div>
</section>

<form class="card" onsubmit={submit} autocomplete="off">
  <h3>{form.id ? "Edit expense" : "Add an expense"}</h3>
  <div class="row-form">
    <input type="date" aria-label="Date" bind:value={form.date} max={now} required />
    <input class="grow" placeholder="Item, such as Headphones" aria-label="Item" bind:this={itemInput} bind:value={form.item} maxlength="120" required />
    <input class="grow" placeholder="Category, such as Tech" aria-label="Category" bind:value={form.category} list="treat-names" maxlength="60" required />
    <datalist id="treat-names">{#each names as n}<option value={n}></option>{/each}</datalist>
    <input class="amount" placeholder="Amount" aria-label="Amount" bind:value={form.amount} inputmode="decimal" required />
    <button class="primary" type="submit">{form.id ? "Update" : "Add"}</button>
    {#if form.id}<button type="button" class="link" onclick={() => (form = blank())}>Cancel</button>{/if}
  </div>
  <p class="chips below"><span class="muted small">Categories:</span>
    {#each names as n (n)}<button type="button" class="chip" class:on={form.category === n} onclick={() => (form.category = n)}>{n}</button>{/each}
    <span class="muted small">or type a new one</span>
    <button type="button" class="link small" onclick={onManage}>Change categories</button>
  </p>
</form>

<section class="card">
  <div class="card-head">
    <h3>Expenses</h3>
    {#if used.length > 1}
      <select aria-label="Show category" value={wanted} onchange={(e) => ((filter = e.currentTarget.value), (limit = PAGE))}>
        <option value="">All categories</option>
        {#each used as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
      </select>
    {/if}
  </div>
  <table class="plain">
    {#if list.length}<thead><tr><th>Date</th><th>Item</th><th>Category</th><th class="num">Amount</th><th></th></tr></thead>{/if}
    <tbody>
      {#each list.slice(0, limit) as x (x.id)}
        <tr class:editing={form.id === x.id}>
          <td class="nowrap">{niceDate(x.date)}</td>
          <td>{x.item}</td>
          <td>{nameOf(x.category_id)}</td>
          <td class="num">{money(x.amount, cur)}</td>
          <td class="row-actions"><button class="link" onclick={() => edit(x)}>Edit</button><button class="link danger" onclick={() => remove(x)}>Delete</button></td>
        </tr>
      {:else}
        <tr><td class="muted">Nothing recorded yet. This is for treats and extras, and is kept separate from your cashflow plan.</td></tr>
      {/each}
    </tbody>
  </table>
  {#if list.length > limit}<button onclick={() => (limit += PAGE)}>Show more</button>{/if}
</section>
