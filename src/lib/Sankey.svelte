<script>
  import { money } from "../api.js";
  import { labelSpot, layout, placeOf, PLAIN_CHART } from "./sankey.js";
  import { guides, snap, step } from "./snap.js";
  import Key from "./Key.svelte";
  import ResetKey from "./ResetKey.svelte";

  // With `edit`, boxes and labels can be moved and chosen:
  // { selected, onSelect(id or null), onBox(id, change) }.
  let { data, minHeight = 320, edit = null, least = $bindable(0) } = $props();

  let width = $state(0);
  let hover = $state(null); // the link or node under the pointer
  let drag = $state(null); // the box or label being moved
  let nudged = $state(null); // the box last moved with the arrow keys
  const cur = $derived(data.settings.default_currency);
  const chart = $derived(data.cashflow_chart ?? PLAIN_CHART);
  const compact = $derived(width < 620);
  const plan = $derived(layout(data, Math.max(width, 320), { minHeight, sidePad: compact ? 96 : 150 }));
  const lit = (l) => !hover || hover === l.id || hover === l.from.id || hover === l.to.id;
  const short = (s) => {
    const max = compact ? 13 : 20;
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  };
  $effect(() => {
    least = plan.least ?? 0;
  });

  const share = (v) => `${((v / plan.total) * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  const figure = (v) =>
    ({ amount: () => money(v, cur), percent: () => share(v), both: () => `${money(v, cur)} (${share(v)})`, none: () => "" })[chart.values]();

  const pen = document.createElement("canvas").getContext("2d");
  const measure = (text, weight, size) => {
    pen.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
    return pen.measureText(text).width;
  };
  function label(n, moved) {
    const size = chart.label_size;
    const name = `${n.account?.tracked ? "⚑ " : ""}${short(n.name)}`;
    const value = figure(n.value);
    const gap = n.short && !stub(n) ? shortfall(n) : "";
    const width = Math.max(measure(name, 600, size), measure(value, 400, size - 1), measure(gap, 600, size - 1));
    return { name, value, gap, ...labelSpot(n, plan, { size, lines: 1 + !!value + !!gap, width, ...moved }) };
  }

  // The class gives the usual colour, and a colour chosen for the box wins.
  const kindOf = (n) => (n.type !== "account" ? n.type : n.account.tracked ? "transfer" : "untracked");
  function band(l) {
    if (l.kind === "rest") return { kind: "rest", colour: l.to.box.colour };
    if (chart.links === "plain") return { kind: "plain" };
    const n = { from: l.from, to: l.to }[chart.links];
    if (n) return { kind: kindOf(n), colour: n.box.colour };
    return { kind: l.kind, colour: (l.kind === "spending" ? l.to : l.from).box.colour };
  }

  // The part of a box that nothing comes in to cover, with a stub reaching out
  // to the left where the missing money would arrive, and its label beyond that.
  // A name on the left is in the way, so there the shortfall goes under the name.
  const STUB = 30;
  const shortfall = (n) => `Shortfall ${figure(n.short)}`.trim();
  const stub = (n) => ((n.box.label || n.side) === "left" ? 0 : STUB);

  function describe(n) {
    if (n.type === "rest") return `Remainder in ${n.of.name}: ${money(n.value, cur)} a month comes in and isn't planned to go out`;
    return `${n.name}: ${money(n.value, cur)} a month${n.short ? `, shortfall ${money(n.short, cur)}` : ""}`;
  }

  const lined = $derived.by(() => {
    const id = drag?.moved && drag.part === "box" ? drag.id : nudged;
    const n = edit && id && plan.nodes.find((n) => n.id === id);
    return n ? guides(n, plan) : [];
  });

  const free = (e) => e.altKey || e.ctrlKey || e.metaKey;

  function grab(e, n, part) {
    if (!edit || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    nudged = null;
    const from = part === "box" ? n : label(n);
    drag = { id: n.id, part, px: e.clientX, py: e.clientY, x: part === "box" ? from.x : from.dx, y: part === "box" ? from.y : from.dy, moved: false };
  }
  function pull(e, n) {
    if (!drag || drag.id !== n.id) return;
    const mx = e.clientX - drag.px, my = e.clientY - drag.py;
    if (!drag.moved && Math.hypot(mx, my) < 3) return;
    drag.moved = true;
    hover = n.id;
    let x = drag.x + mx, y = drag.y + my;
    if (drag.part === "box") {
      if (!free(e)) ({ x, y } = snap(n, plan, x, y));
      edit.onBox(n.id, { at: placeOf(n, plan.area, x, y) });
    } else {
      if (!free(e) && Math.abs(x) <= 6) x = 0;
      if (!free(e) && Math.abs(y) <= 6) y = 0;
      const l = label(n, { dx: x, dy: y });
      edit.onBox(n.id, { dx: Math.round(l.dx), dy: Math.round(l.dy) });
    }
  }
  function drop(n, cancelled) {
    if (!drag) return;
    if (!drag.moved && !cancelled) edit.onSelect(n.id);
    drag = null;
  }
  function key(e, n) {
    if (!edit) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      edit.onSelect(n.id);
      return;
    }
    const by = e.shiftKey ? 20 : 4;
    const move = { ArrowUp: ["y", -by], ArrowDown: ["y", by], ArrowLeft: ["x", -by], ArrowRight: ["x", by] }[e.key];
    if (!move) return;
    e.preventDefault();
    const [axis, d] = move;
    const to = { x: n.x, y: n.y, [axis]: free(e) ? n[axis] + d : step(n, plan, axis, d) };
    nudged = n.id;
    edit.onBox(n.id, { at: placeOf(n, plan.area, to.x, to.y) });
  }
</script>

{#snippet stripes(kind, i = "", colour = "")}
  <pattern id="stripes-{kind}{i}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line class="stripe-{kind}" style:stroke={colour || null} y2="7" stroke-width="5" />
  </pattern>
{/snippet}

<div class="chart" class:adjusting={edit} bind:clientWidth={width}>
  {#if !plan.links.length}
    <p class="empty">Your cashflow diagram will appear here as you add money in and money out.</p>
  {:else if width}
    <svg width={plan.width} height={plan.height} role={edit ? "group" : "img"} aria-label="Monthly cashflow from income, through accounts, to spending"
      onpointerdown={() => edit?.onSelect(null)}>
      <defs>
        {@render stripes("short")}
        {#each plan.links as l, i (l.id)}{#if l.kind === "rest"}{@render stripes("rest", i, band(l).colour)}{/if}{/each}
      </defs>
      {#each plan.links as l, i (l.id)}
        {@const b = band(l)}
        {#if l.kind === "rest"}<path class="rest-base" class:dim={!lit(l)} style:fill={b.colour || null} d={l.path} />{/if}
        <path class="flow {b.kind}" class:dim={!lit(l)} style:fill={l.kind === "rest" ? `url(#stripes-rest${i})` : b.colour || null} style:stroke={l.kind === "rest" ? b.colour || null : null} d={l.path} role="presentation"
          onpointerenter={() => (hover = l.id)} onpointerleave={() => (hover = null)}>
          <title>{l.kind === "rest" ? describe(l.to) : `${l.from.name} to ${l.to.name}: ${money(l.amount, cur)} a month`}</title>
        </path>
      {/each}
      {#each lined as g}
        <line class="guide" x1={g.x1} x2={g.x2} y1={g.y1} y2={g.y2} />
      {/each}
      {#each plan.nodes as n (n.id)}
        {@const about = describe(n)}
        <g role="presentation" onpointerenter={() => (hover = n.id)} onpointerleave={() => !drag && (hover = null)}
          onpointermove={(e) => pull(e, n)} onpointerup={() => drop(n, false)} onpointercancel={() => drop(n, true)}>
          <title>{about}</title>
          <rect class="node {n.type}" class:untracked={n.account && !n.account.tracked} class:chosen={edit?.selected === n.id} style:fill={n.box.colour || null}
            x={n.x} y={n.y} width={plan.nodeWidth} height={n.h} rx="2" />
          {#if n.short}
            <rect class="short-part" x={n.x} y={n.y + n.h - n.shortH} width={plan.nodeWidth} height={n.shortH} rx="2" />
            {#if stub(n)}
              {@const size = chart.label_size - 1}
              {@const top = n.y + n.h - n.shortH}
              <rect class="short-stub" x={n.x - stub(n)} y={n.y + n.h - n.shortH} width={stub(n)} height={n.shortH} />
              <!-- Level with the stub, or just below the bands that arrive above it. -->
              <text class="node-short" style:font-size="{size}px" x={Math.max(n.x - stub(n) - 6, measure(shortfall(n), 600, size) + 2)}
                y={top + Math.max(size * 0.85, n.shortH / 2 + size * 0.35)} text-anchor="end">{shortfall(n)}</text>
            {/if}
          {/if}
          {#if edit}
            {@const h = Math.max(16, n.h)}
            <!-- Bigger than the box, so that thin ones are easy to grab. -->
            <rect class="handle" x={n.x - 4} y={n.y - (h - n.h) / 2} width={plan.nodeWidth + 8} height={h} rx="3"
              role="button" tabindex="0" aria-pressed={edit.selected === n.id} aria-label="{about}. Arrow keys move it, Enter chooses it."
              onpointerdown={(e) => grab(e, n, "box")} onkeydown={(e) => key(e, n)} onblur={() => (nudged = null)} />
          {/if}
          {#if n.box.label !== "hidden"}
            {@const t = label(n)}
            <g class="label" role="presentation" onpointerdown={(e) => grab(e, n, "label")}>
              {#if edit}<rect class="label-area" {...t.box} rx="3" />{/if}
              <text class="node-name" style:font-size="{chart.label_size}px" x={t.x} y={t.y} text-anchor={t.anchor}>{t.name}</text>
              {#if t.value}<text class="node-value" style:font-size="{chart.label_size - 1}px" x={t.x} y={t.y + t.line} text-anchor={t.anchor}>{t.value}</text>{/if}
              {#if t.gap}<text class="node-short" style:font-size="{chart.label_size - 1}px" x={t.x} y={t.y + t.line * (t.value ? 2 : 1)} text-anchor={t.anchor}>{t.gap}</text>{/if}
            </g>
          {/if}
        </g>
      {/each}
      {#each lined as g}
        {#each g.dots as [x, y]}<circle class="guide-dot" cx={x} cy={y} r="3" />{/each}
      {/each}
    </svg>
    <ul class="legend">
      <li><Key id="flow-in">Money in</Key></li>
      <li><Key id="flow-account">Account (⚑ tracked)</Key></li>
      {#if plan.nodes.some((n) => n.account && !n.account.tracked)}<li><Key id="flow-untracked">Account, not tracked</Key></li>{/if}
      <li><Key id="flow-out">Spending</Key></li>
      {#if plan.nodes.some((n) => n.type === "rest")}<li><Key id="flow-rest" shape="hatched">Remainder</Key></li>{/if}
      {#if plan.nodes.some((n) => n.short)}<li><Key id="flow-short" shape="hatched">Shortfall</Key></li>{/if}
      <ResetKey ids={["flow-in", "flow-account", "flow-untracked", "flow-out", "flow-rest", "flow-short"]} />
    </ul>
  {/if}
</div>
