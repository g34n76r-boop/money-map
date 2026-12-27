<script>
  import { api, errText } from "../api.js";
  import { chartColours, withColour } from "./colours.js";
  import { theme } from "./theme.svelte.js";

  let { view, onChange, onError } = $props();

  const settings = $derived(view.data.settings);
  const charts = $derived(chartColours(view.data));
  const chosen = $derived(new Map(settings.chart_colours.map((c) => [c.key, c.colour])));
  // The starting colours differ between light and dark mode.
  const starting = $derived.by(() => {
    void theme.dark;
    const css = getComputedStyle(document.documentElement);
    return (base) => css.getPropertyValue(base).trim();
  });

  async function save(chart_colours) {
    try {
      onChange(await api.updateSettings({ ...settings, chart_colours }));
    } catch (e) {
      onError(errText(e));
    }
  }
  const pick = (key, colour) => save(withColour(settings.chart_colours, key, colour));
</script>

<div class="card-head">
  <h3>Chart colours</h3>
  <button onclick={() => save([])} disabled={!chosen.size}>Reset all</button>
</div>
<p class="muted">Choose a square to change its colour. Your colours are used in both light and dark mode.</p>
<div class="colours">
  {#each charts as c (c.chart)}
    <div class="colour-group" role="group" aria-label={c.chart}>
      <h4>{c.chart}</h4>
      {#each c.items as i (i.key)}
        <div class="colour">
          <label>
            <input type="color" value={chosen.get(i.key) ?? starting(i.base)} onchange={(e) => pick(i.key, e.currentTarget.value)} />
            {i.name}
          </label>
          {#if chosen.has(i.key)}<button class="link" onclick={() => pick(i.key, null)} aria-label="Reset {i.name}">Reset</button>{/if}
        </div>
      {/each}
    </div>
  {/each}
</div>
