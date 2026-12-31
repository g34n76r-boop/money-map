<script>
  import { money } from "../api.js";
  import { flags, labelRoom, labelSpot, layout, placeOf, PLAIN_CHART } from "./sankey.js";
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
  const plan = $derived(layout(data, Math.max(width, 320), { minHeight, sidePad: compact ? 112 : 170 }));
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
    let name = `${n.account?.tracked ? "⚑ " : ""}${short(n.name)}`;
    // Shorten a name that would cover its box, unless the label was moved there.
    const room = (moved ?? n.box).dx ? Infinity : labelRoom(n, plan);
    while (name.length > 4 && measure(name, 600, size) > room) name = `${name.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
    const value = figure(n.value);
    const width = Math.max(measure(name, 600, size), measure(value, 400, size - 1));
    return { name, value, ...labelSpot(n, plan, { size, lines: value ? 2 : 1, width, ...moved }) };
  }

  const flagText = (n) => `${n.flag.kind} ${figure(n.flag.amount)}`.trim();
  const marks = $derived.by(() => {
    if (!plan.nodes.some((n) => n.flag)) return [];
    const size = chart.label_size - 1;
    const labels = plan.nodes.filter((n) => n.box.label !== "hidden").map((n) => label(n).box);
    return flags(plan, labels, (n) => ({ width: measure(flagText(n), 600, size) + 12, height: size * 1.2 + 6 }))
      .map((m) => ({ ...m, size, text: flagText(plan.nodes.find((n) => n.id === m.id)) }));
  });

  // The class gives the usual colour, and a colour chosen for the box wins.
  const kindOf = (n) => (n.type !== "account" ? n.type : n.account.tracked ? "transfer" : "untracked");
  function band(l) {
    if (chart.links === "plain") return { kind: "plain" };
    const n = { from: l.from, to: l.to }[chart.links];
    if (n) return { kind: kindOf(n), colour: n.box.colour };
    return { kind: l.kind, colour: (l.kind === "spending" ? l.to : l.from).box.colour };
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

<div class="chart" class:adjusting={edit} bind:clientWidth={width}>
  {#if !plan.links.length}
    <p class="empty">Your cashflow diagram will appear here as you add money in and money out.</p>
  {:else if width}
    <svg width={plan.width} height={plan.height} role={edit ? "group" : "img"} aria-label="Monthly cashflow from income, through accounts, to spending"
      onpointerdown={() => edit?.onSelect(null)}>
      {#each plan.links as l (l.id)}
        {@const b = band(l)}
        <path class="flow {b.kind}" class:dim={!lit(l)} style:fill={b.colour || null} d={l.path} role="presentation"
          onpointerenter={() => (hover = l.id)} onpointerleave={() => (hover = null)}>
          <title>{l.from.name} to {l.to.name}: {money(l.amount, cur)} a month</title>
        </path>
      {/each}
      {#each lined as g}
        <line class="guide" x1={g.x1} x2={g.x2} y1={g.y1} y2={g.y2} />
      {/each}
      {#each plan.nodes as n (n.id)}
        {@const about = `${n.name}: ${money(n.value, cur)} a month${n.flag ? `, ${n.flag.kind.toLowerCase()} ${money(n.flag.amount, cur)}` : ""}`}
        <g role="presentation" onpointerenter={() => (hover = n.id)} onpointerleave={() => !drag && (hover = null)}
          onpointermove={(e) => pull(e, n)} onpointerup={() => drop(n, false)} onpointercancel={() => drop(n, true)}>
          <title>{about}</title>
          <rect class="node {n.type}" class:untracked={n.account && !n.account.tracked} class:chosen={edit?.selected === n.id} style:fill={n.box.colour || null}
            x={n.x} y={n.y} width={plan.nodeWidth} height={n.h} rx="2" />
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
            </g>
          {/if}
        </g>
      {/each}
      {#if marks.length}
        <defs>
          <pattern id="flag-stripes" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect class="flag-tint" width="6" height="6" /><line class="flag-line" y2="6" stroke-width="3" />
          </pattern>
        </defs>
        <g class="flags" aria-hidden="true">
          {#each marks as m (m.id)}
            <rect class="flag-outline" {...m.outline} />
            <rect class="flag-gap" fill="url(#flag-stripes)" {...m.gap} />
          {/each}
          {#each marks as m (m.id)}
            {#if m.line}<line class="flag-line" {...m.line} />{/if}
            <rect class="flag-label" {...m.label} rx="4" />
            <text class="flag-text" style:font-size="{m.size}px" x={m.label.x + m.label.width / 2} y={m.label.y + m.label.height / 2} dy="0.35em" text-anchor="middle">{m.text}</text>
          {/each}
        </g>
      {/if}
      {#each lined as g}
        {#each g.dots as [x, y]}<circle class="guide-dot" cx={x} cy={y} r="3" />{/each}
      {/each}
    </svg>
    <ul class="legend">
      <li><Key id="flow-in">Money in</Key></li>
      <li><Key id="flow-account">Account (⚑ tracked)</Key></li>
      {#if plan.nodes.some((n) => n.account && !n.account.tracked)}<li><Key id="flow-untracked">Account, not tracked</Key></li>{/if}
      <li><Key id="flow-out">Spending</Key></li>
      {#if marks.length}<li><Key id="flow-flag" shape="dashed">Shortfall or remainder</Key></li>{/if}
      <ResetKey ids={["flow-in", "flow-account", "flow-untracked", "flow-out", "flow-flag"]} />
    </ul>
  {/if}
</div>
