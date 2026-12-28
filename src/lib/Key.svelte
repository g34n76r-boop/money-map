<script>
  // One entry in a chart's key. Clicking it opens the colour picker, and the
  // chart follows the picker until a colour is settled on, which is then saved.
  import { getContext } from "svelte";
  import { BASES, colourOf } from "./colours.js";
  import { theme } from "./theme.svelte.js";

  /** id: from colours.js. base: the colour it starts from, for ids not listed there. */
  let { id, base = BASES[id], shape = "", children } = $props();

  const colours = getContext("colours");
  const value = $derived.by(() => {
    void theme.dark; // the starting colours differ between light and dark mode
    return colours.chosen.get(id) ?? getComputedStyle(document.documentElement).getPropertyValue(base).trim();
  });
</script>

<label class="pick" title="Change this colour">
  <input type="color" {value} oninput={(e) => colours.preview(id, e.currentTarget.value)} onchange={(e) => colours.save(id, e.currentTarget.value)} />
  <i class="key {shape}" style:--slice={colourOf(id, base)}></i><span>{@render children()}</span>
</label>
