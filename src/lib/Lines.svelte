<script>
  // Balances over time, one line for each case. Points are { x, y }, with x in
  // years or ages and y in pence.
  import { money, moneyShort } from "../api.js";
  import { tickStep } from "./finance.js";

  /** series: [{ id, name, points }], the main one first. marks: [{ x, text }] */
  let { series, marks = [], label, heading } = $props();

  let width = $state(0);
  let hover = $state(null);
  const H = 320, L = 62, R = 18, T = 26, B = 30;

  const all = $derived(series.flatMap((s) => s.points));
  const from = $derived(Math.min(...all.map((p) => p.x)));
  const to = $derived(Math.max(...all.map((p) => p.x)));
  const max = $derived(Math.max(100, ...all.map((p) => p.y)));
  const step = $derived(tickStep(max));
  const top = $derived(Math.ceil(max / step) * step);
  const x = $derived((v) => L + ((v - from) / (to - from || 1)) * (width - L - R));
  const y = $derived((v) => T + (1 - v / top) * (H - T - B));
  const every = $derived([1, 2, 5, 10, 20].find((n) => ((width - L - R) / (to - from || 1)) * n >= 46) ?? 50);
  const ticks = $derived(Array.from({ length: Math.floor(to) - Math.ceil(from) + 1 }, (_, i) => Math.ceil(from) + i).filter((v) => v % every === 0));
  // A line that has ended stays at nothing.
  const at = (s, v) => s.points.findLast((p) => p.x <= v + 0.001)?.y ?? 0;

  function move(e) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const v = from + ((px - L) / (width - L - R)) * (to - from);
    const xs = series[0].points.map((p) => p.x);
    hover = xs.reduce((best, p) => (Math.abs(p - v) < Math.abs(best - v) ? p : best), xs[0]);
  }
</script>

<div class="chart" bind:clientWidth={width}>
  {#if width}
    <svg {width} height={H} role="img" aria-label={label} onpointermove={move} onpointerleave={() => (hover = null)}>
      {#each Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) as t}
        <line class={t ? "grid" : "axis"} x1={L} x2={width - R} y1={y(t)} y2={y(t)} />
        <text class="tick" x={L - 8} y={y(t) + 4} text-anchor="end">{moneyShort(t)}</text>
      {/each}
      {#each ticks as t}<text class="tick" x={x(t)} y={H - 9} text-anchor="middle">{t}</text>{/each}
      {#each marks.filter((m) => m.x > from && m.x < to) as m, i}
        <line class="milestone" x1={x(m.x)} x2={x(m.x)} y1={T - 8} y2={H - B} />
        <text class="tick" x={x(m.x) + (m.left ? -6 : 6)} y={T - 12 + i * 15} text-anchor={m.left ? "end" : "start"}>{m.text}</text>
      {/each}
      {#each series.toReversed() as s (s.id)}
        <polyline class="line-series {s.id}" points={s.points.map((p) => `${x(p.x)},${y(p.y)}`).join(" ")} />
      {/each}
      {#if hover !== null}
        <line class="crosshair" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />
        {#each series.toReversed() as s (s.id)}<circle class="point {s.id}" cx={x(hover)} cy={y(at(s, hover))} r="5" />{/each}
      {/if}
    </svg>
    {#if hover !== null}
      <div class="tip" class:flip={x(hover) > width / 2} style:left="{x(hover)}px">
        <strong>{heading(hover)}</strong>
        {#each series as s (s.id)}<span><i class="key series-line {s.id}"></i>{s.name} <b>{money(Math.round(at(s, hover)))}</b></span>{/each}
      </div>
    {/if}
    {#if series.length > 1}
      <ul class="legend">{#each series as s (s.id)}<li><i class="key series-line {s.id}"></i>{s.name}</li>{/each}</ul>
    {/if}
  {/if}
</div>
