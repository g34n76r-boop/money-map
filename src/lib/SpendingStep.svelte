<script>
  // The last step of Getting Started: whether to have the Spending tab, with
  // made-up spending to show what it gives. The example is never saved.
  import { api, attempt } from "../api.js";
  import SpendingPie from "./SpendingPie.svelte";

  let { view, onChange, onError } = $props();

  const on = $derived(view.data.settings.spending_tab);
  const set = (spending_tab) => attempt(() => api.updateSettings({ ...view.data.settings, spending_tab }), onChange, onError);

  const DAY = "2027-01-01";
  const EXAMPLE = [["Eating out", 8600], ["Clothing", 6500], ["Hobbies", 4200], ["Gifts", 3000]];
  const example = $derived({
    settings: view.data.settings,
    categories: EXAMPLE.map(([name], i) => ({ id: `example-${i}`, name, kind: "treat", slot: i })),
    expenses: EXAMPLE.map(([, amount], i) => ({ category_id: `example-${i}`, date: DAY, amount })),
  });
</script>

<h1 id="spending-question">Do you want to enable the spending tracker?</h1>
<p class="lead">This allows you to log individual expenses so you can monitor what you buy and how much you spend beyond your budget.</p>
<div class="two">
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
    <SpendingPie data={example} today={DAY} example />
    <p class="muted small">Made-up figures, to show what your dashboard could look like.</p>
  </section>
</div>
