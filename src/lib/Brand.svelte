<script>
  import { theme } from "./theme.svelte.js";

  // The logo or banner, in its light or dark version. `name` is "logo" or "banner".
  let { name, alt = "" } = $props();
</script>

<img class="brand-{name}" src="/{name}-{theme.dark ? 'dark' : 'light'}.svg" {alt} />
