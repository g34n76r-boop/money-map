<script>
  // How often to enter data, and on which day.
  import { api, errText, niceDate, today } from "../api.js";
  import { nextCheckIn, WEEKDAYS } from "./finance.js";

  let { view, onChange, onError, currency = false } = $props();
  const s = $derived(view.data.settings);

  // `field` and `was` put an input back when its new value is refused.
  async function save(changes, field, was) {
    try {
      onChange(await api.updateSettings({ ...s, ...changes }));
    } catch (e) {
      if (field) field.value = was;
      onError(errText(e));
    }
  }
</script>

<div class="row-form">
  <label class="inline">Enter data
    <select value={s.check_in_every} onchange={(e) => save({ check_in_every: e.currentTarget.value, check_in_day: 1 })}>
      <option value="weekly">weekly</option>
      <option value="monthly">monthly (recommended)</option>
      <option value="quarterly">quarterly</option>
    </select>
  </label>
  {#if s.check_in_every === "weekly"}
    <label class="inline">on
      <select value={s.check_in_day} onchange={(e) => save({ check_in_day: Number(e.currentTarget.value) })}>
        {#each WEEKDAYS as d, i}<option value={i + 1}>{d}</option>{/each}
      </select>
    </label>
  {:else}
    <label class="inline">on day
      <input class="day" type="number" min="1" max="31" value={s.check_in_day} onchange={(e) => save({ check_in_day: Number(e.currentTarget.value) }, e.currentTarget, s.check_in_day)} />
    </label>
  {/if}
  {#if currency}
    <label class="inline">Currency
      <input class="day" maxlength="3" value={s.default_currency} onchange={(e) => save({ default_currency: e.currentTarget.value }, e.currentTarget, s.default_currency)} />
    </label>
  {/if}
</div>
<p class="muted small">The next date is {niceDate(nextCheckIn(s, today()))}.{s.check_in_every === "quarterly" ? " Quarters start in January, April, July and October." : ""}</p>
