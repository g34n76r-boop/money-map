<script>
  // Turns the Spending and calculator tabs on and off.
  import { api, attempt } from "../api.js";

  let { view, onChange, onError } = $props();

  const setTab = (key, on) => attempt(() => api.updateSettings({ ...view.data.settings, [key]: on }), onChange, onError);
</script>

<h3>Optional tabs</h3>
<p class="chips">
  {#each [["spending_tab", "Spending"], ["pension_tab", "Pension"], ["mortgage_tab", "Mortgage"], ["loans_tab", "Other loans"]] as [key, label] (key)}
    <label class="check"><input type="checkbox" checked={view.data.settings[key]} onchange={(e) => setTab(key, e.currentTarget.checked)} /> {label}</label>
  {/each}
</p>
<p class="muted small">Turning a tab off hides it. What you filled in is kept for when you turn it on again.</p>
