<script>
  // Turns the calculator tabs on and off.
  import { api, errText } from "../api.js";

  let { view, onChange, onError } = $props();

  async function setTab(key, on) {
    try {
      onChange(await api.updateSettings({ ...view.data.settings, [key]: on }));
    } catch (e) {
      onError(errText(e));
    }
  }
</script>

<h3>Calculator tabs</h3>
<p class="chips">
  {#each [["pension_tab", "Pension"], ["mortgage_tab", "Mortgage"], ["loans_tab", "Other loans"]] as [key, label] (key)}
    <label class="check"><input type="checkbox" checked={view.data.settings[key]} onchange={(e) => setTab(key, e.currentTarget.checked)} /> {label}</label>
  {/each}
</p>
<p class="muted small">Turning a tab off hides it. What you filled in is kept for when you turn it on again.</p>
