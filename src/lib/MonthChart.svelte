<script>
  // One month of scheduled payments: a bar for each day money moves, and the
  // running total as a line, like the height profile of a walk.
  import { money, moneyShort } from "../api.js";
  import { daysInMonth, monthPlan, tickStep } from "./finance.js";
  import Key from "./Key.svelte";
  import ResetKey from "./ResetKey.svelte";
  import Tip from "./Tip.svelte";
  import YAxis from "./YAxis.svelte";

  let { items, year, month, currency } = $props();

  let width = $state(0);
  let hover = $state(null); // day of the month
  const H = 250, L = 62, R = 14, T = 14, B = 28;

  const last = $derived(daysInMonth(year, month));
  const events = $derived(monthPlan(items, year, month));
  const days = $derived.by(() => {
    const out = Array.from({ length: last }, () => ({ in: 0, out: 0, balance: 0, names: [] }));
    for (const e of events) {
      const d = out[e.day - 1];
      d[e.item.amount > 0 ? "in" : "out"] += e.item.amount;
      d.names.push(e.item);
    }
    let balance = 0;
    for (const d of out) d.balance = balance += d.in + d.out;
    return out;
  });
  const hi = $derived(Math.max(0, ...days.flatMap((d) => [d.in, d.balance])));
  const lo = $derived(Math.min(0, ...days.flatMap((d) => [d.out, d.balance])));
  const step = $derived(tickStep(hi - lo));
  const ticks = $derived.by(() => {
    const t = [];
    for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step; v += step) t.push(v);
    return t;
  });
  const slot = $derived((width - L - R) / last);
  const x = (day) => L + (day - 0.5) * slot;
  const y = $derived((v) => T + ((ticks.at(-1) - v) / (ticks.at(-1) - ticks[0] || 1)) * (H - T - B));
  const line = $derived(days.map((d, i) => `${i ? "V" : `M${L} ${y(0)}V`}${y(d.balance)}H${L + (i + 1) * slot}`).join(""));
  const bar = $derived(Math.min(14, Math.max(4, slot - 4)));

  function move(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const d = Math.floor((e.clientX - box.left - L) / slot) + 1;
    hover = d >= 1 && d <= last ? d : null;
  }
</script>

<div class="chart" bind:clientWidth={width}>
  {#if !events.length}
    <p class="empty">Nothing is scheduled this month.</p>
  {:else if width}
    <svg {width} height={H} role="img" aria-label="Payments by day of the month, also listed below" onpointermove={move} onpointerleave={() => (hover = null)}>
      <YAxis {ticks} {y} left={L} right={width - R} format={(t) => moneyShort(t, currency)} />
      {#each [1, 5, 10, 15, 20, 25, last] as d}<text class="tick" x={x(d)} y={H - 8} text-anchor="middle">{d}</text>{/each}
      <path class="profile-fill" d="{line}V{y(0)}Z" />
      {#each days as d, i}
        {#if d.in}<rect class="bar-in" x={x(i + 1) - bar / 2} width={bar} y={y(d.in)} height={y(0) - y(d.in)} rx="2" />{/if}
        {#if d.out}<rect class="bar-out" x={x(i + 1) - bar / 2} width={bar} y={y(0)} height={y(d.out) - y(0)} rx="2" />{/if}
      {/each}
      <path class="profile" d={line} />
      {#if hover}<line class="crosshair" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />{/if}
    </svg>
    {#if hover}
      {@const d = days[hover - 1]}
      <Tip x={x(hover)} {width}>
        <strong>Day {hover}</strong>
        {#each d.names as i (i.id)}<span>{i.name} <b class:neg={i.amount < 0}>{money(i.amount, currency)}</b></span>{/each}
        <span class="muted">Running total <b class:neg={d.balance < 0}>{money(d.balance, currency)}</b></span>
      </Tip>
    {/if}
    <ul class="legend">
      <li><Key id="month-in">Arrives</Key></li>
      <li><Key id="month-out">Leaves</Key></li>
      <li><Key id="month-total">Running total of the month's payments</Key></li>
      <ResetKey ids={["month-in", "month-out", "month-total"]} />
    </ul>
  {/if}
</div>
