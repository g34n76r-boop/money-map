<script>
  // Non-essential spending each month against the target zone.
  import { money, moneyShort } from "../api.js";
  import { MONTHS, spendingByMonth, tickStep } from "./finance.js";
  import TargetNote from "./TargetNote.svelte";

  let { data, today } = $props();

  let width = $state(0);
  let hover = $state(null);
  const H = 290, L = 62, R = 18, T = 14, B = 30;

  const cur = $derived(data.settings.default_currency);
  const target = $derived(data.settings.spending_target);
  const rows = $derived(spendingByMonth(data, today));
  const max = $derived(Math.max(100, target * 1.15, ...rows.map((r) => r.total)));
  const step = $derived(tickStep(max));
  const top = $derived(Math.ceil(max / step) * step);
  const y = $derived((v) => T + (1 - v / top) * (H - T - B));
  const slot = $derived((width - L - R) / Math.max(1, rows.length - 1));
  const x = $derived((i) => (rows.length === 1 ? (L + width - R) / 2 : L + i * slot));
  const every = $derived(Math.max(1, Math.ceil(84 / slot)));
  const over = (r) => target > 0 && r.total > target;
  const label = (r) => `${MONTHS[+r.month.slice(5) - 1]} ${r.month.slice(0, 4)}`;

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
      {#each Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) as t}
        <line class={t ? "grid" : "axis"} x1={L} x2={width - R} y1={y(t)} y2={y(t)} />
        <text class="tick" x={L - 8} y={y(t) + 4} text-anchor="end">{moneyShort(t, cur)}</text>
      {/each}
      {#each rows as r, i}
        {#if (rows.length - 1 - i) % every === 0}
          <text class="tick" x={x(i)} y={H - 9} text-anchor={rows.length > 1 && i === rows.length - 1 ? "end" : rows.length > 1 && i === 0 ? "start" : "middle"}>{label(r)}</text>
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
      <div class="tip" class:flip={x(hover) > width / 2} style:left="{x(hover)}px">
        <strong>{label(r)}{hover === rows.length - 1 ? " so far" : ""}: {money(r.total, cur)}</strong>
        {#if target}<span>{over(r) ? "Over target by" : "Under target by"} <b>{money(Math.abs(target - r.total), cur)}</b></span>{/if}
      </div>
    {/if}
    <ul class="legend">
      <li><i class="key trend-key"></i>Spent in the month</li>
      {#if target}
        <li><i class="key zone-key"></i>Target zone, under {money(target, cur)}</li>
        {#if rows.some(over)}<li><i class="key over-key"></i>Over target</li>{/if}
      {/if}
    </ul>
  {/if}
</div>
