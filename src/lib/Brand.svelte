<script>
  import { theme } from "./theme.svelte.js";

  // The logo, banner or mountain, in its light or dark version. `name` is "logo",
  // "banner" or "mountain".
  let { name, alt = "" } = $props();
</script>

<img class="brand-{name}" src="/{name}-{theme.dark ? 'dark' : 'light'}.svg" {alt} />
