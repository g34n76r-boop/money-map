<script>
  import { money } from "../api.js";
  import { layout } from "./sankey.js";
  import Key from "./Key.svelte";
  import ResetKey from "./ResetKey.svelte";

  let { data, minHeight = 320 } = $props();

  let width = $state(0);
  let hover = $state(null); // the link or node under the pointer
  const cur = $derived(data.settings.default_currency);
  const compact = $derived(width < 620);
  const plan = $derived(layout(data, Math.max(width, 320), { minHeight, sidePad: compact ? 96 : 150 }));
  const lit = (l) => !hover || hover === l.id || hover === l.from.id || hover === l.to.id;
  const short = (s) => {
    const max = compact ? 13 : 20;
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  };
</script>

<div class="chart" bind:clientWidth={width}>
  {#if !plan.links.length}
    <p class="empty">Your cashflow diagram will appear here as you add money in and money out.</p>
  {:else if width}
    <svg width={plan.width} height={plan.height} role="img" aria-label="Monthly cashflow from income, through accounts, to spending">
      {#each plan.links as l (l.id)}
        <path class="flow {l.kind}" class:dim={!lit(l)} d={l.path} stroke-width={l.width} role="presentation"
          onpointerenter={() => (hover = l.id)} onpointerleave={() => (hover = null)}>
          <title>{l.from.name} to {l.to.name}: {money(l.amount, cur)} a month</title>
        </path>
      {/each}
      {#each plan.nodes as n (n.id)}
        {@const tx = n.side === "left" ? n.x - 8 : n.side === "right" ? n.x + plan.nodeWidth + 8 : n.x + plan.nodeWidth / 2}
        {@const ty = n.side === "top" ? n.y - 22 : n.y + n.h / 2 - 2}
        {@const anchor = { left: "end", right: "start", top: "middle" }[n.side]}
        <g role="presentation" onpointerenter={() => (hover = n.id)} onpointerleave={() => (hover = null)}>
          <title>{n.name}: {money(n.value, cur)} a month{n.type === "account" && n.in > n.out && n.out > 0 ? `, ${money(n.in - n.out, cur)} stays in` : ""}</title>
          <rect class="node {n.type}" class:untracked={n.account && !n.account.tracked} x={n.x} y={n.y} width={plan.nodeWidth} height={n.h} rx="2" />
          <text class="node-name" x={tx} y={ty} text-anchor={anchor}>{n.account?.tracked ? "⚑ " : ""}{short(n.name)}</text>
          <text class="node-value" x={tx} y={ty + 15} text-anchor={anchor}>{money(n.value, cur)}</text>
        </g>
      {/each}
    </svg>
    <ul class="legend">
      <li><Key id="flow-in">Money in</Key></li>
      <li><Key id="flow-account">Account (⚑ tracked)</Key></li>
      {#if plan.nodes.some((n) => n.account && !n.account.tracked)}<li><Key id="flow-untracked">Account, not tracked</Key></li>{/if}
      <li><Key id="flow-out">Spending</Key></li>
      <ResetKey ids={["flow-in", "flow-account", "flow-untracked", "flow-out"]} />
    </ul>
  {/if}
</div>
