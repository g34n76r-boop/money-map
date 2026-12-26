<script>
  // The logo or banner, in the version that suits the system's light or dark
  // setting. `name` is "logo" or "banner".
  let { name, alt = "" } = $props();
</script>

<picture>
  <source srcset="/{name}-dark.svg" media="(prefers-color-scheme: dark)" />
  <img class="brand-{name}" src="/{name}-light.svg" {alt} />
</picture>
