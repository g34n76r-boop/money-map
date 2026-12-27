<script>
  // The box of figures beside the pointer on a chart.
  let { x, width, children } = $props();
</script>

<div class="tip" class:flip={x > width / 2} style:left="{x}px">{@render children()}</div>
