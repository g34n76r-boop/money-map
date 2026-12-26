<script>
  import { theme, setTheme } from "./theme.svelte.js";
  import Symbol from "./Symbol.svelte";

  // `label` shows the words beside the symbol.
  let { label = false } = $props();
  const next = $derived(theme.dark ? "light" : "dark");
  const words = $derived(theme.dark ? "Light mode" : "Dark mode");
</script>

<button class="theme-toggle" type="button" title={words} aria-label={words} onclick={() => setTheme(next)}>
  <Symbol name={theme.dark ? "sun" : "moon"} size={20} />{#if label}<span>{words}</span>{/if}
</button>
