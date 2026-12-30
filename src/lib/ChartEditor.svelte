<script>
  // Cashflow tab: move and restyle the parts of the Sankey diagram.
  import { onDestroy, untrack } from "svelte";
  import { api, attempt } from "../api.js";
  import Sankey from "./Sankey.svelte";
  import { PLAIN_BOX, PLAIN_CHART, restId, shortId, withBox } from "./sankey.js";
  import { theme } from "./theme.svelte.js";

  let { view, minHeight, onChange, onError } = $props();

  const SAVE_MS = 300;

  // Drawn from here while adjusting, so that it keeps up with the pointer.
  let chart = $state.raw(untrack(() => view.data.cashflow_chart));
  let selected = $state(null);
  let least = $state(0);
  let timer;

  const data = $derived({ ...view.data, cashflow_chart: chart });
  const account = $derived(view.data.accounts.find((a) => a.id === selected));
  const category = $derived(view.data.categories.find((c) => c.id === selected));
  const rest = $derived(view.data.accounts.find((a) => restId(a.id) === selected));
  const lacking = $derived(view.data.accounts.find((a) => shortId(a.id) === selected));
  const box = $derived(chart.boxes.find((b) => b.id === selected) ?? PLAIN_BOX);
  // Colour boxes need a real colour to start from.
  const usual = $derived.by(() => {
    void theme.dark;
    const css = getComputedStyle(document.documentElement);
    const [chosen, base] = account ? (account.tracked ? ["flow-account", "--g-cash"] : ["flow-untracked", "--g-other"])
      : rest ? ["flow-rest", "--rest"] : lacking ? ["flow-short", "--neg"] : category?.kind === "income" ? ["flow-in", "--in"] : ["flow-out", "--out"];
    return (css.getPropertyValue(`--c-${chosen}`) || css.getPropertyValue(base)).trim();
  });

  function change(next) {
    chart = next;
    clearTimeout(timer);
    timer = setTimeout(send, SAVE_MS);
  }
  async function send() {
    timer = null;
    const sent = chart;
    const ok = await attempt(() => api.saveCashflowChart(sent), onChange, onError);
    if (!ok && chart === sent) chart = view.data.cashflow_chart;
  }
  onDestroy(() => {
    if (!timer) return;
    clearTimeout(timer);
    send();
  });

  const set = (key) => (e) => change({ ...chart, [key]: e.currentTarget.type === "range" ? Number(e.currentTarget.value) : e.currentTarget.value });
  const setBox = (id, c) => change(withBox(chart, id, c));
  const resetBoxes = (c) => change(chart.boxes.reduce((all, b) => withBox(all, b.id, c), chart));

  const HOME = { at: null, dx: 0, dy: 0 };
  const moved = (b) => b.at || b.dx || b.dy;
</script>

<section class="card">
  <div class="chart-tools">
    <label class="inline">Ends
      <select value={chart.ends} onchange={set("ends")}>
        <option value="near">Next stage</option>
        <option value="right">Far right</option>
      </select>
    </label>
    <label class="inline">Bands
      <select value={chart.links} onchange={set("links")}>
        <option value="kind">In, out or between</option>
        <option value="from">Colour of source</option>
        <option value="to">Colour of target</option>
        <option value="plain">Plain</option>
      </select>
    </label>
    <label class="inline">Figures
      <select value={chart.values} onchange={set("values")}>
        <option value="amount">Amounts</option>
        <option value="percent">Share of total</option>
        <option value="both">Both</option>
        <option value="none">Hidden</option>
      </select>
    </label>
    <label class="inline">Label size
      <input type="range" min="10" max="20" value={chart.label_size} oninput={set("label_size")} />
    </label>
    <label class="inline">Height
      <input type="range" min={Math.max(200, least)} max={Math.max(1200, least)} step="10" value={chart.height || Math.max(minHeight, least)} oninput={set("height")} />
    </label>
  </div>

  <div class="chart-tools chosen-box">
    {#if account || category || rest || lacking}
      <strong>{rest ? `Remainder in ${rest.name}` : lacking ? `Shortfall in ${lacking.name}` : (account ?? category).name}</strong>
      <label class="inline">Colour
        <input type="color" value={box.colour || usual} onchange={(e) => setBox(selected, { colour: e.currentTarget.value })} />
      </label>
      <label class="inline">Label
        <select value={box.label} onchange={(e) => setBox(selected, { label: e.currentTarget.value, dx: 0, dy: 0 })}>
          <option value="">Automatic</option>
          <option value="left">Left</option>
          <option value="right">Right</option>
          <option value="above">Above</option>
          <option value="below">Below</option>
          <option value="hidden">Hidden</option>
        </select>
      </label>
      <button class="link" disabled={!moved(box)} onclick={() => setBox(selected, HOME)}>Reset position</button>
      <button class="link" disabled={!box.colour} onclick={() => setBox(selected, { colour: "" })}>Reset colour</button>
    {:else}
      <span class="muted">Drag a box or label to move it. Boxes snap into line; hold Alt to move freely. Click one to change its colour or label.</span>
    {/if}
  </div>

  <Sankey {data} minHeight={chart.height || minHeight} bind:least edit={{ selected, onSelect: (id) => (selected = id), onBox: setBox }} />

  <div class="chart-tools below">
    <button disabled={!chart.boxes.some(moved)} onclick={() => resetBoxes(HOME)}>Reset layout</button>
    <button disabled={!chart.boxes.some((b) => b.colour)} onclick={() => resetBoxes({ colour: "" })}>Reset box colours</button>
    <button disabled={JSON.stringify(chart) === JSON.stringify({ ...PLAIN_CHART })} onclick={() => change(PLAIN_CHART)}>Reset everything</button>
  </div>
</section>
