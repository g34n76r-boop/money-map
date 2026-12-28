<svelte:options namespace="svg" />

<script>
  // The lines across a chart and the figure beside each. The one at nothing is
  // the axis.
  let { ticks, y, left, right, format } = $props();
</script>

{#each ticks as t}
  <line class={t ? "grid" : "axis"} x1={left} x2={right} y1={y(t)} y2={y(t)} />
  <text class="tick" x={left - 8} y={y(t) + 4} text-anchor="end">{format(t)}</text>
{/each}
