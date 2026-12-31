<script>
  // Share of non-essential spending by category.
  import { money } from "../api.js";
  import { pieBase, pieColour } from "./colours.js";
  import { spendingByCategory } from "./finance.js";
  import Key from "./Key.svelte";
  import ResetKey from "./ResetKey.svelte";

  /** example: only to look at, so without the period and colour choices. */
  let { data, today, example = false } = $props();

  let width = $state(0);
  let period = $state("month");
  let hover = $state(null);
  const H = 250, R = 88, CY = H / 2;

  const cur = $derived(data.settings.default_currency);
  const spent = $derived(spendingByCategory(data, period, today));
  const cx = $derived(width / 2);
  const at = $derived((turn, r) => [cx + r * Math.sin(turn * 2 * Math.PI), CY - r * Math.cos(turn * 2 * Math.PI)]);
  const slices = $derived.by(() => {
    let from = 0;
    return spent.rows.map((r) => {
      const to = from + r.share, mid = (from + to) / 2;
      const [lx, ly] = at(mid, R + 14);
      const s = { ...r, from, to, lx, ly, side: mid < 0.5 ? "start" : "end" };
      from = to;
      return s;
    });
  });
  const wedge = $derived((s) => `M${cx} ${CY}L${at(s.from, R).join(" ")}A${R} ${R} 0 ${s.share > 0.5 ? 1 : 0} 1 ${at(s.to, R).join(" ")}Z`);
  const percent = (r) => (r.share < 0.01 ? "<1%" : `${Math.round(r.share * 100)}%`);
  const most = $derived(width < 500 ? 11 : 14);
  const short = $derived((s) => (s.length > most ? `${s.slice(0, most - 1).trimEnd()}…` : s));
</script>

<div class="card-head">
  <h3>{example ? "Example: non-essential" : "Non-essential"} spending by category</h3>
  {#if !example}<div class="segmented small" role="group" aria-label="Period">
    {#each [["month", "This month"], ["year", "12 months"], ["all", "All"]] as [id, label]}
      <button class:active={period === id} aria-pressed={period === id} onclick={() => ((period = id), (hover = null))}>{label}</button>
    {/each}
  </div>{/if}
</div>
<div class="chart" bind:clientWidth={width}>
  {#if !spent.rows.length}
    <p class="empty">{data.expenses.length ? "Nothing recorded for this period." : "Add an expense on the Spending tab to see it here."}</p>
  {:else if width}
    <svg {width} height={H} role="img" aria-label="Non-essential spending by category, also listed below">
      {#each slices as s (s.id)}
        <g role="presentation" class:dim={hover && hover !== s.id} onpointerenter={() => (hover = s.id)} onpointerleave={() => (hover = null)}>
          <title>{s.name}: {money(s.amount, cur)}, {percent(s)}</title>
          {#if s.share > 0.9999}<circle class="slice cat" style:--slice={pieColour(s)} {cx} cy={CY} r={R} />{:else}<path class="slice cat" style:--slice={pieColour(s)} d={wedge(s)} />{/if}
          {#if s.share >= 0.07}<text x={s.lx} y={s.ly + 5} text-anchor={s.side}>{width < 440 ? "" : `${short(s.name)} `}{percent(s)}</text>{/if}
        </g>
      {/each}
    </svg>
    <table class="plain key-table">
      <tbody>
        {#each spent.rows as r (r.id)}
          <tr><td><Key id="pie-{r.id}" base={pieBase(r)} fixed={example}>{r.name}</Key></td><td class="num">{money(r.amount, cur)}</td><td class="num muted">{percent(r)}</td></tr>
        {/each}
        <tr><td><strong>Total</strong></td><td class="num"><strong>{money(spent.total, cur)}</strong></td><td></td></tr>
      </tbody>
    </table>
    <ResetKey ids={spent.rows.map((r) => `pie-${r.id}`)} />
  {/if}
</div>
