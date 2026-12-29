<script>
  // Non-essential spending each month against the target zone.
  import { money, moneyShort } from "../api.js";
  import { monthLabel, spendingByMonth, ticksTo } from "./finance.js";
  import Key from "./Key.svelte";
  import ResetKey from "./ResetKey.svelte";
  import TargetNote from "./TargetNote.svelte";
  import Tip from "./Tip.svelte";
  import YAxis from "./YAxis.svelte";

  let { data, today } = $props();

  let width = $state(0);
  let hover = $state(null);
  const H = 290, L = 62, R = 18, T = 14, B = 30;

  const cur = $derived(data.settings.default_currency);
  const target = $derived(data.settings.spending_target);
  const rows = $derived(spendingByMonth(data, today));
  const max = $derived(Math.max(100, target * 1.15, ...rows.map((r) => r.total)));
  const ticks = $derived(ticksTo(max));
  const top = $derived(ticks.at(-1));
  const y = $derived((v) => T + (1 - v / top) * (H - T - B));
  const slot = $derived((width - L - R) / Math.max(1, rows.length - 1));
  const x = $derived((i) => (rows.length === 1 ? (L + width - R) / 2 : L + i * slot));
  const every = $derived(Math.max(1, Math.ceil(84 / slot)));
  const over = (r) => target > 0 && r.total > target;

  function move(e) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - L;
    hover = rows.length === 1 ? 0 : Math.min(rows.length - 1, Math.max(0, Math.round(px / slot)));
  }
</script>

<div class="card-head"><h3>Non-essential spending each month</h3></div>
{#if rows.length}<p><TargetNote {data} {today} /></p>{/if}
<div class="chart" bind:clientWidth={width}>
  {#if !rows.length}
    <p class="empty">Your monthly total and target zone will appear here after your first expense.</p>
  {:else if width}
    <svg {width} height={H} role="img" aria-label="Non-essential spending each month{target ? `, with a target of less than ${money(target, cur)}` : ''}" onpointermove={move} onpointerleave={() => (hover = null)}>
      {#if target}<rect class="zone" x={L} width={width - L - R} y={y(target)} height={y(0) - y(target)} />{/if}
      <YAxis {ticks} {y} left={L} right={width - R} format={(t) => moneyShort(t, cur)} />
      {#each rows as r, i}
        {#if (rows.length - 1 - i) % every === 0}
          <text class="tick" x={x(i)} y={H - 9} text-anchor={rows.length > 1 && i === rows.length - 1 ? "end" : rows.length > 1 && i === 0 ? "start" : "middle"}>{monthLabel(r.month)}</text>
        {/if}
      {/each}
      {#if target}
        <line class="target" x1={L} x2={width - R} y1={y(target)} y2={y(target)} />
      {/if}
      {#if hover !== null && rows[hover]}<line class="crosshair" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />{/if}
      <polyline class="trend" points={rows.map((r, i) => `${x(i)},${y(r.total)}`).join(" ")} />
      {#each rows as r, i}<circle class="dot" class:over={over(r)} cx={x(i)} cy={y(r.total)} r="5" />{/each}
    </svg>
    {#if hover !== null && rows[hover]}
      {@const r = rows[hover]}
      <Tip x={x(hover)} {width}>
        <strong>{monthLabel(r.month)}{hover === rows.length - 1 ? " so far" : ""}: {money(r.total, cur)}</strong>
        {#if target}<span>{over(r) ? "Over target by" : "Under target by"} <b>{money(Math.abs(target - r.total), cur)}</b></span>{/if}
      </Tip>
    {/if}
    <ul class="legend">
      <li><Key id="line-spent">Spent in the month</Key></li>
      {#if target}
        <li><Key id="line-target" shape="zone-key">Target zone, under {money(target, cur)}</Key></li>
        {#if rows.some(over)}<li><Key id="line-over">Over target</Key></li>{/if}
      {/if}
      <ResetKey ids={["line-spent", "line-target", "line-over"]} />
    </ul>
  {/if}
</div>
