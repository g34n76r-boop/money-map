<script>
  // The last step of Getting Started: whether to have the Spending tab, with
  // made-up spending to show what it gives. The example is never saved.
  import { api, attempt, money, niceDate, today } from "../api.js";
  import { addDays } from "./finance.js";
  import SpendingPie from "./SpendingPie.svelte";

  let { view, onChange, onError } = $props();

  const on = $derived(view.data.settings.spending_tab);
  const set = (spending_tab) => attempt(() => api.updateSettings({ ...view.data.settings, spending_tab }), onChange, onError);

  // Ids become part of the names of colours, which can't have spaces.
  const idOf = (category) => `example-${category.replace(" ", "-")}`;
  // Last month, so that none of the dates are still to come.
  const end = addDays(`${today().slice(0, 7)}-01`, -1);
  const EXAMPLE = [
    [27, "Birthday present", "Gifts", 3000],
    [22, "Dinner with friends", "Eating out", 5200],
    [18, "Art supplies", "Hobbies", 2400],
    [13, "Trainers", "Clothing", 6500],
    [9, "Sunday lunch", "Eating out", 3400],
    [4, "Climbing session", "Hobbies", 1800],
  ].map(([day, item, category, amount]) => ({ date: `${end.slice(0, 8)}${String(day).padStart(2, "0")}`, item, category_id: idOf(category), category, amount }));
  const example = $derived({
    settings: view.data.settings,
    categories: ["Eating out", "Clothing", "Hobbies", "Gifts"].map((name, slot) => ({ id: idOf(name), name, kind: "treat", slot })),
    expenses: EXAMPLE,
  });
</script>

<h1 id="spending-question">Do you want to enable the spending tracker?</h1>
<p class="lead">This allows you to log individual expenses so you can monitor what you buy and how much you spend beyond your budget.</p>
<div class="two">
  <div class="stack">
    <section class="card">
      <p>Money map doesn't expect you to log every purchase (that would be tedious!), just the ones that are significant to you.</p>
      <p>Frequent spending should be captured by budgeting in the cashflow tab.</p>
      <div class="segmented" role="group" aria-labelledby="spending-question">
        <button class:active={on} aria-pressed={on} onclick={() => set(true)}>Yes</button>
        <button class:active={!on} aria-pressed={!on} onclick={() => set(false)}>No</button>
      </div>
      <p class="muted small">You can turn it on or off later in Settings.</p>
    </section>
    <section class="card">
      <h3>Example: expenses you log</h3>
      <table class="plain">
        <thead><tr><th>Date</th><th>Item</th><th>Category</th><th class="num">Amount</th></tr></thead>
        <tbody>
          {#each EXAMPLE as x}
            <tr><td class="nowrap">{niceDate(x.date)}</td><td>{x.item}</td><td>{x.category}</td><td class="num">{money(x.amount, view.data.settings.default_currency)}</td></tr>
          {/each}
        </tbody>
      </table>
    </section>
  </div>
  <section class="card">
    <SpendingPie data={example} today={end} example />
    <p class="muted small">Made-up expenses, to show what your dashboard could look like.</p>
  </section>
</div>
