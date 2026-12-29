<script>
  // Puts a chart's colours back. Only there once one of them has been changed.
  import { getContext } from "svelte";

  let { ids } = $props();

  const colours = getContext("colours");
</script>

{#if ids.some((id) => colours.chosen.has(id))}
  <button class="link reset-key" onclick={() => colours.reset(ids)}>Reset colours</button>
{/if}
