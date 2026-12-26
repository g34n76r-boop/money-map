<script>
  // What you own by type over time, stacked, as areas or columns.
  import { money, moneyShort } from "../api.js";
  import { assetColour } from "./colours.js";
  import { diversification, MONTHS, tickStep } from "./finance.js";

  let { data, today } = $props();

  let width = $state(0);
  let form = $state("area");
  let unit = $state("money");
  let hover = $state(null);
  const H = 300, L = 62, R = 14, T = 14, B = 30;

  const cur = $derived(data.settings.default_currency);
  const chart = $derived(diversification(data, today));
  const rows = $derived(chart.rows);
  // One month can't be drawn as an area.
  const kind = $derived(rows.length < 2 ? "column" : form);
  const part = $derived((r, g) => (unit === "share" ? (r.total ? ((r.values[g] ?? 0) / r.total) * 100 : 0) : (r.values[g] ?? 0)));
  const step = $derived(unit === "share" ? 25 : tickStep(Math.max(1, ...rows.map((r) => r.total))));
  const top = $derived(unit === "share" ? 100 : Math.ceil(Math.max(1, ...rows.map((r) => r.total)) / step) * step);
  const y = $derived((v) => T + (1 - v / top) * (H - T - B));
  const slot = $derived((width - L - R) / (kind === "area" ? rows.length - 1 : rows.length));
  const x = $derived((i) => L + (kind === "area" ? i : i + 0.5) * slot);
  const bar = $derived(Math.min(48, Math.max(2, slot * 0.7)));

  // [from, to] of each group in each month.
  const stack = $derived.by(() => {
    const base = rows.map(() => 0);
    return chart.groups.map(({ id: g, name }) => ({
      g,
      name,
      spans: rows.map((r, i) => {
        const from = base[i];
        base[i] += part(r, g);
        return [from, base[i]];
      }),
    }));
  });
  const area = $derived((spans) => {
    const p = (i, k) => `${x(i)} ${y(spans[i][k])}`;
    const idx = spans.map((_, i) => i);
    return `M${idx.map((i) => p(i, 1)).join("L")}L${idx.reverse().map((i) => p(i, 0)).join("L")}Z`;
  });
  const label = (r) => `${MONTHS[+r.month.slice(5) - 1]} ${r.month.slice(0, 4)}`;
  const every = $derived(Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor((width - L - R) / 78)))));
  const latest = $derived(rows.at(-1));

  function move(e) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - L;
    const i = kind === "area" ? Math.round(px / slot) : Math.floor(px / slot);
    hover = i >= 0 && i < rows.length ? i : null;
  }
</script>

<div class="card-head">
  <h3>What you own</h3>
  {#if rows.length}
    <div class="toggles">
      <div class="segmented small" role="group" aria-label="Units">
        <button class:active={unit === "money"} onclick={() => (unit = "money")}>Amount</button>
        <button class:active={unit === "share"} onclick={() => (unit = "share")}>Share</button>
      </div>
      <div class="segmented small" role="group" aria-label="Chart type">
        <button class:active={kind === "area"} disabled={rows.length < 2} onclick={() => (form = "area")}>Area</button>
        <button class:active={kind === "column"} onclick={() => (form = "column")}>Columns</button>
      </div>
    </div>
  {/if}
</div>
<div class="chart" bind:clientWidth={width}>
  {#if !chart.groups.length}
    <p class="empty">Your savings and investments will build up here after your first data entry.</p>
  {:else if width}
    <svg {width} height={H} role="img" aria-label="Value of what you own by type each month" onpointermove={move} onpointerleave={() => (hover = null)}>
      {#each Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) as t}
        <line class={t ? "grid" : "axis"} x1={L} x2={width - R} y1={y(t)} y2={y(t)} />
        <text class="tick" x={L - 8} y={y(t) + 4} text-anchor="end">{unit === "share" ? `${t}%` : moneyShort(t, cur)}</text>
      {/each}
      {#each stack as s (s.g)}
        {#if kind === "area"}
          <path class="slice cat" style:--slice={assetColour(data, s.g)} d={area(s.spans)} />
        {:else}
          {#each s.spans as [a, b], i}
            {#if b > a}<rect class="slice cat" style:--slice={assetColour(data, s.g)} x={x(i) - bar / 2} width={bar} y={y(b)} height={y(a) - y(b)} />{/if}
          {/each}
        {/if}
      {/each}
      {#each rows as r, i}
        {#if (rows.length - 1 - i) % every === 0}
          <text class="tick" x={x(i)} y={H - 9} text-anchor={kind === "area" && rows.length > 1 && i === rows.length - 1 ? "end" : kind === "area" && i === 0 ? "start" : "middle"}>{label(r)}</text>
        {/if}
      {/each}
      {#if hover !== null}<line class="crosshair" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />{/if}
    </svg>
    {#if hover !== null && rows[hover]}
      {@const r = rows[hover]}
      <div class="tip" class:flip={x(hover) > width / 2} style:left="{x(hover)}px">
        <strong>{label(r)}: {money(r.total, cur)}</strong>
        {#each [...chart.groups].reverse() as { id: g, name } (g)}
          {#if r.values[g]}<span><i class="key cat" style:--slice={assetColour(data, g)}></i>{name} <b>{money(r.values[g], cur)}</b></span>{/if}
        {/each}
      </div>
    {/if}
    <ul class="legend">
      {#each chart.groups as { id: g, name } (g)}
        <li><i class="key cat" style:--slice={assetColour(data, g)}></i>{name} <span class="muted">{latest.total ? Math.round(((latest.values[g] ?? 0) / latest.total) * 100) : 0}%</span></li>
      {/each}
    </ul>
  {/if}
</div>
