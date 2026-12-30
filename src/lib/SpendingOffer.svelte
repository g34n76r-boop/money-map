<script>
  // Asks in Getting Started whether to have the Spending tab.
  import { api, attempt } from "../api.js";

  let { view, onChange, onError } = $props();

  const on = $derived(view.data.settings.spending_tab);
  const set = (spending_tab) => attempt(() => api.updateSettings({ ...view.data.settings, spending_tab }), onChange, onError);
</script>

<section class="card">
  <div class="card-head">
    <h3 id="spending-offer">Enable spending tab?</h3>
    <div class="segmented" role="group" aria-labelledby="spending-offer">
      <button class:active={on} aria-pressed={on} onclick={() => set(true)}>Yes</button>
      <button class:active={!on} aria-pressed={!on} onclick={() => set(false)}>No</button>
    </div>
  </div>
  <p>Allows tracking of individual expenses so you can monitor what you buy and how much you spend beyond your budget.</p>
  <p>Money map doesn't expect you to log every purchase (that would be tedious!), just the ones that are significant to you. Frequent spending should be captured by budgeting in the cashflow tab.</p>
  <p class="muted small">You can turn it on or off later in Settings.</p>
</section>
