<script>
  import { api, attempt, money, centsToInput, today } from "../api.js";
  import { activeAccounts, amountOf, guessKind, KINDS } from "./finance.js";
  import { planTotals } from "./sankey.js";
  import Sankey from "./Sankey.svelte";
  import Symbol from "./Symbol.svelte";

  let { view, onChange, onError } = $props();

  const data = $derived(view.data);
  const cur = $derived(data.settings.default_currency);
  const accounts = $derived(activeAccounts(data));
  const totals = $derived(planTotals(data));
  const nameOf = (id) => data.accounts.find((a) => a.id === id)?.name ?? "";
  const headings = (kind) => data.categories.filter((c) => c.kind === kind).map((c) => c.name);

  let accountName = $state("");
  const blank = () => ({ id: "", name: "", amount: "", account_id: "", to_account_id: "" });
  let forms = $state({ income: blank(), spending: blank(), transfer: blank() });

  async function run(work, done) {
    if (await attempt(work, onChange, onError)) done?.();
  }

  function addAccount(e) {
    e.preventDefault();
    const kind = guessKind(accountName);
    const k = KINDS[kind];
    run(
      () => api.upsertAccount({ name: accountName, kind, archived: false, tracked: true, track_returns: !!k.returns, main: !!k.main, added_on: today() }),
      () => (accountName = ""),
    );
  }

  function saveFlow(e, kind) {
    e.preventDefault();
    const f = forms[kind];
    const flow = { ...f, kind, account_id: f.account_id || accounts[0]?.id, to_account_id: kind === "transfer" ? f.to_account_id : null };
    // Keep the account chosen: the next row usually uses the same one.
    run(() => api.upsertFlow({ ...flow, amount: amountOf(f.amount) }), () => (forms[kind] = { ...blank(), account_id: flow.account_id }));
  }

  function edit(f) {
    forms[f.kind] = {
      id: f.id,
      name: data.categories.find((c) => c.id === f.category_id)?.name ?? "",
      amount: centsToInput(f.amount),
      account_id: f.account_id,
      to_account_id: f.to_account_id ?? "",
    };
  }
</script>

{#snippet picker(form, key, label)}
  <select bind:value={() => form[key] || (key === "account_id" ? accounts[0]?.id : ""), (v) => (form[key] = v)} aria-label={label} required>
    {#if key === "to_account_id"}<option value="" disabled>to account…</option>{/if}
    {#each accounts as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
  </select>
{/snippet}

{#snippet flows(kind, title, hint, placeholder, tip = "")}
  {@const form = forms[kind]}
  <fieldset disabled={!accounts.length || (kind === "transfer" && accounts.length < 2)}>
    <legend><Symbol name={kind === "transfer" ? "compass" : kind} size={16} /> {title}</legend>
    <p class="muted small">{hint}</p>
    {#if tip}<p class="note small">{tip}</p>{/if}
    <ul class="items">
      {#each data.flows.filter((f) => f.kind === kind) as f (f.id)}
        <li class:editing={form.id === f.id}>
          <span class="grow">
            {#if kind === "transfer"}{nameOf(f.account_id)} to {nameOf(f.to_account_id)}
            {:else}{data.categories.find((c) => c.id === f.category_id)?.name}
              <span class="muted">{kind === "income" ? "into" : "from"} {nameOf(f.account_id)}</span>{/if}
          </span>
          <span class="num">{money(f.amount, cur)}</span>
          <button type="button" class="link" onclick={() => edit(f)}>Edit</button>
          <button type="button" class="link danger" onclick={() => run(() => api.deleteFlow(f.id))}>Remove</button>
        </li>
      {/each}
    </ul>
    <form class="row-form" onsubmit={(e) => saveFlow(e, kind)}>
      {#if kind === "transfer"}
        {@render picker(form, "account_id", "From account")}
        {@render picker(form, "to_account_id", "To account")}
      {:else}
        <input class="grow" {placeholder} aria-label="Name" bind:value={form.name} list="{kind}-names" maxlength="60" required />
        <datalist id="{kind}-names">{#each headings(kind === "income" ? "income" : "expense") as h}<option value={h}></option>{/each}</datalist>
        {@render picker(form, "account_id", kind === "income" ? "Into account" : "From account")}
      {/if}
      <input class="amount" placeholder="per month" aria-label="Amount per month" bind:value={form.amount} inputmode="decimal" required />
      <button type="submit">{form.id ? "Update" : "Add"}</button>
      {#if form.id}<button type="button" class="link" onclick={() => (forms[kind] = blank())}>Cancel</button>{/if}
    </form>
  </fieldset>
{/snippet}

<div class="editor">
  <div class="card forms">
    <fieldset>
      <legend><Symbol name="flag" size={16} /> Accounts</legend>
      <p class="muted small">Everywhere you hold money, invest or owe. Tick the ones you want to track.</p>
      <ul class="items">
        {#each accounts as a (a.id)}
          <li>
            <label class="check grow">
              <input type="checkbox" checked={a.tracked} onchange={(e) => run(() => api.upsertAccount({ ...a, tracked: e.currentTarget.checked }))} />
              {a.name}
            </label>
            <button type="button" class="link danger" onclick={() => run(() => api.deleteAccount(a.id))}>Remove</button>
          </li>
        {/each}
      </ul>
      <form class="row-form" onsubmit={addAccount}>
        <input class="grow" placeholder="Such as Current account or Shares ISA" aria-label="Account name" bind:value={accountName} maxlength="80" required />
        <button type="submit">Add</button>
      </form>
    </fieldset>
    {@render flows("income", "Money in", "Pay, pensions, benefits, rent you receive.", "Such as Salary")}
    {@render flows("spending", "Money out", "Rough monthly figures are fine. Group small things together.", "Such as Groceries",
      "If you budget for different outgoings, include that here. For ones that vary, such as groceries or fuel, use your budget or an average month.")}
    {@render flows("transfer", "Between your accounts", "Regular saving and investing.", "")}
  </div>

  <div class="card map-side">
    <h3>Your month</h3>
    <p class="plan-line">
      <span>In <strong>{money(totals.income, cur)}</strong></span>
      <span>Out <strong>{money(totals.spending, cur)}</strong></span>
      <span>{totals.left < 0 ? "Short by" : "Kept"} <strong>{money(Math.abs(totals.left), cur)}</strong></span>
    </p>
    {#each totals.short as s (s.account.id)}
      <p class="note"><strong>Shortfall:</strong> {s.account.name} pays out {money(s.by, cur)} a month more than it receives.</p>
    {/each}
    <Sankey {data} />
  </div>
</div>
