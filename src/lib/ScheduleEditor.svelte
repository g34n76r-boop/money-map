<script>
  import { api, money, centsToInput, errText, today } from "../api.js";
  import { activeAccounts, subscriptionCost, MONTHS } from "./finance.js";
  import MonthChart from "./MonthChart.svelte";
  import Symbol from "./Symbol.svelte";

  let { view, onChange, onError } = $props();

  const data = $derived(view.data);
  const cur = $derived(data.settings.default_currency);
  const mains = $derived(activeAccounts(data).filter((a) => a.main || data.schedule.some((s) => s.account_id === a.id)));
  let picked = $state("");
  const account = $derived(mains.find((a) => a.id === picked) ?? mains[0]);
  const items = $derived(data.schedule.filter((s) => s.account_id === account?.id));
  const subs = $derived(subscriptionCost(items));

  let year = $state(+today().slice(0, 4));
  let month = $state(+today().slice(5, 7));
  function shift(n) {
    const m = year * 12 + month - 1 + n;
    year = Math.floor(m / 12);
    month = (m % 12) + 1;
  }

  const blank = () => ({ id: "", name: "", direction: "out", amount: "", frequency: "monthly", day: 1, month: 1, subscription: false });
  let form = $state(blank());
  let dayInput = $state();

  // Cashflow items for this account that have no date yet.
  const suggestions = $derived(
    data.flows
      .filter((f) => f.account_id === account?.id || f.to_account_id === account?.id)
      .map((f) => {
        const arrives = f.kind === "income" || f.to_account_id === account.id;
        const other = f.to_account_id === account.id ? f.account_id : f.to_account_id;
        const name = f.kind === "transfer" ? data.accounts.find((a) => a.id === other)?.name : data.categories.find((c) => c.id === f.category_id)?.name;
        return { id: f.id, name: name ?? "", amount: f.amount, arrives };
      })
      .filter((s) => s.name && !items.some((i) => i.name.toLowerCase() === s.name.toLowerCase())),
  );
  function use(s) {
    form = { ...blank(), name: s.name, amount: centsToInput(s.amount), direction: s.arrives ? "in" : "out" };
    dayInput?.select();
  }

  function edit(i) {
    form = { ...i, amount: centsToInput(Math.abs(i.amount)), direction: i.amount > 0 ? "in" : "out", month: i.month || 1 };
  }

  async function submit(e) {
    e.preventDefault();
    const amount = form.amount.trim().replace(/^[+-]/, "");
    try {
      onChange(
        await api.upsertScheduleItem({
          id: form.id,
          name: form.name,
          account_id: account.id,
          amount: form.direction === "out" ? `-${amount}` : amount,
          frequency: form.frequency,
          day: Number(form.day),
          month: form.frequency === "annual" ? Number(form.month) : 0,
          subscription: form.direction === "out" && form.subscription,
        }),
      );
      form = { ...blank(), subscription: form.subscription, frequency: form.frequency };
    } catch (err) {
      onError(errText(err));
    }
  }
  async function remove(i) {
    try {
      onChange(await api.deleteScheduleItem(i.id));
      if (form.id === i.id) form = blank();
    } catch (err) {
      onError(errText(err));
    }
  }
  const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
</script>

{#snippet list(frequency, title)}
  {@const rows = items.filter((i) => i.frequency === frequency).sort((a, b) => a.month - b.month || a.day - b.day)}
  <div class="card">
    <h3>{title}</h3>
    <table class="plain">
      <tbody>
        {#each rows as i (i.id)}
          <tr class:editing={form.id === i.id}>
            <td class="nowrap">{ordinal(i.day)}{i.month ? ` ${MONTHS[i.month - 1]}` : ""}</td>
            <td>{i.name}{#if i.subscription} <span class="tag">Subscription</span>{/if}</td>
            <td class="num" class:neg={i.amount < 0}>{i.amount > 0 ? "+" : ""}{money(i.amount, cur)}</td>
            <td class="row-actions">
              <button class="link" onclick={() => edit(i)}>Edit</button>
              <button class="link danger" onclick={() => remove(i)}>Remove</button>
            </td>
          </tr>
        {:else}
          <tr><td class="muted">Nothing added yet.</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#if !account}
  <p class="card">No main accounts yet. Mark an account as a main account to plan what arrives and leaves.</p>
{:else}
  {#if mains.length > 1}
    <div class="segmented" role="group" aria-label="Main account">
      {#each mains as a (a.id)}
        <button class:active={a.id === account.id} onclick={() => ((picked = a.id), (form = blank()))}><Symbol name={a.kind} size={16} /> {a.name}</button>
      {/each}
    </div>
  {/if}

  <div class="card">
    <div class="card-head">
      <h3>{account.name}: {MONTHS[month - 1]} {year}</h3>
      <div class="stepper">
        <button onclick={() => shift(-1)} aria-label="Previous month">‹</button>
        <button onclick={() => shift(1)} aria-label="Next month">›</button>
      </div>
    </div>
    <MonthChart {items} {year} {month} currency={cur} />
  </div>

  <form class="card" onsubmit={submit}>
    <h3>{form.id ? "Edit payment" : "Add a payment"}</h3>
    {#if suggestions.length && !form.id}
      <p class="chips"><span class="muted small">From your cashflow:</span>
        {#each suggestions as s (s.id)}<button type="button" class="chip" onclick={() => use(s)}>{s.name}</button>{/each}
      </p>
    {/if}
    <div class="row-form">
      <select bind:value={form.direction} aria-label="Direction"><option value="out">Leaves</option><option value="in">Arrives</option></select>
      <input class="grow" placeholder="Such as Rent, Salary or Netflix" aria-label="Name" bind:value={form.name} maxlength="80" required />
      <input class="amount" placeholder="Amount" aria-label="Amount" bind:value={form.amount} inputmode="decimal" required />
      <select bind:value={form.frequency} aria-label="How often"><option value="monthly">Monthly</option><option value="annual">Annual</option></select>
      <label class="inline">on day <input class="day" type="number" min="1" max="31" bind:this={dayInput} bind:value={form.day} required /></label>
      {#if form.frequency === "annual"}
        <select bind:value={form.month} aria-label="Month">{#each MONTHS as m, i}<option value={i + 1}>{m}</option>{/each}</select>
      {/if}
      {#if form.direction === "out"}<label class="check"><input type="checkbox" bind:checked={form.subscription} /> Subscription</label>{/if}
      <button class="primary" type="submit">{form.id ? "Update" : "Add"}</button>
      {#if form.id}<button type="button" class="link" onclick={() => (form = blank())}>Cancel</button>{/if}
    </div>
  </form>

  <div class="two">
    {@render list("monthly", "Every month")}
    {@render list("annual", "Once a year")}
  </div>
  {#if subs.perYear}
    <p class="card subs">
      Subscriptions: <strong>{money(subs.monthly, cur)}</strong> a month and <strong>{money(subs.annual, cur)}</strong> in annual payments,
      which is <strong>{money(subs.perYear, cur)}</strong> a year.
    </p>
  {/if}
{/if}
